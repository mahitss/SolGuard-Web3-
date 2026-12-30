package metrics

import (
	"fmt"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestNormalizeLabelsAreLowCardinality(t *testing.T) {
	routeCases := map[string]string{
		"/health":             RouteHealth,
		"/v1/simulate":        RouteSimulate,
		"/v1/decode-evaluate": RouteDecodeEvaluate,
		"/v1/billing/status":  RouteBillingStatus,
		"/webhooks/dodo":      RouteDodoWebhook,
		"/metrics":            RouteMetrics,
		"/does-not-exist":     RouteOther,
		"/v1/simulate/extra":  RouteOther,
		"/v1/simulate?account_id=acct_secret_value":   RouteOther,
		"/users/0xdeadbeef/private?api_key=secret123": RouteOther,
		"": RouteOther,
	}
	for input, want := range routeCases {
		if got := NormalizeRoute(input); got != want {
			t.Fatalf("NormalizeRoute(%q) = %q, want %q", input, got, want)
		}
	}

	methodCases := map[string]string{
		"GET":           "GET",
		"post":          "POST",
		"  DELETE  ":    "DELETE",
		"CUSTOM-SECRET": methodOther,
		"":              methodOther,
	}
	for input, want := range methodCases {
		if got := NormalizeMethod(input); got != want {
			t.Fatalf("NormalizeMethod(%q) = %q, want %q", input, got, want)
		}
	}

	if got := NormalizeStatus(200); got != "200" {
		t.Fatalf("NormalizeStatus(200) = %q, want 200", got)
	}
	if got := NormalizeStatus(999); got != RouteOther {
		t.Fatalf("NormalizeStatus(999) = %q, want other", got)
	}
	if got := NormalizeTier("PRO"); got != TierPro {
		t.Fatalf("NormalizeTier(PRO) = %q, want pro", got)
	}
	if got := NormalizeTier("enterprise-secret"); got != TierOther {
		t.Fatalf("NormalizeTier(custom) = %q, want other", got)
	}
	if got := NormalizeWebhookOutcome("custom-secret"); got != WebhookOutcomeError {
		t.Fatalf("NormalizeWebhookOutcome(custom) = %q, want error", got)
	}
}

func TestConcurrentCounterIncrements(t *testing.T) {
	registry := NewRegistry()
	const (
		workers    = 16
		iterations = 50
	)
	var waitGroup sync.WaitGroup
	for range workers {
		waitGroup.Add(1)
		go func() {
			defer waitGroup.Done()
			for range iterations {
				registry.ObserveHTTPRequest(RouteHealth, "GET", 200, 5*time.Millisecond)
				registry.IncRateLimitRejection(TierFree, 429)
				registry.IncRateLimitRejection(TierPro, 429)
				registry.IncWebhookOutcome(WebhookOutcomeProcessed)
				registry.IncEngineError(502)
			}
		}()
	}
	waitGroup.Wait()

	const expected = workers * iterations
	output := registry.Render()
	wantFragments := []string{
		fmt.Sprintf(`solguard_http_requests_total{route="/health",method="GET",status="200"} %d`, expected),
		fmt.Sprintf(`solguard_http_request_duration_seconds_count{route="/health"} %d`, expected),
		fmt.Sprintf(`solguard_rate_limit_rejections_total{tier="free",status="429"} %d`, expected),
		fmt.Sprintf(`solguard_rate_limit_rejections_total{tier="pro",status="429"} %d`, expected),
		fmt.Sprintf(`solguard_billing_webhook_outcomes_total{outcome="processed"} %d`, expected),
		fmt.Sprintf(`solguard_engine_errors_total{status="502"} %d`, expected),
	}
	for _, fragment := range wantFragments {
		if !strings.Contains(output, fragment) {
			t.Fatalf("rendered metrics missing %q\n%s", fragment, output)
		}
	}
}

func TestHistogramBucketOrderingAndCumulativeCounts(t *testing.T) {
	wantBounds := []float64{0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10}
	if len(requestDurationBuckets) != len(wantBounds) {
		t.Fatalf("bucket length = %d, want %d", len(requestDurationBuckets), len(wantBounds))
	}
	for i, want := range wantBounds {
		if requestDurationBuckets[i] != want {
			t.Fatalf("bucket[%d] = %v, want %v", i, requestDurationBuckets[i], want)
		}
	}

	registry := NewRegistry()
	for _, duration := range []time.Duration{
		3 * time.Millisecond,
		20 * time.Millisecond,
		300 * time.Millisecond,
		6 * time.Second,
	} {
		registry.ObserveHTTPRequest(RouteSimulate, "POST", 200, duration)
	}

	output := registry.Render()
	expectedLE := []string{"0.005", "0.01", "0.025", "0.05", "0.1", "0.25", "0.5", "1", "2.5", "5", "10", "+Inf"}
	expectedCounts := []uint64{1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4}

	previousIndex := -1
	for i, le := range expectedLE {
		line := fmt.Sprintf(
			`solguard_http_request_duration_seconds_bucket{route="/v1/simulate",le="%s"} %d`,
			le,
			expectedCounts[i],
		)
		index := strings.Index(output, line)
		if index < 0 {
			t.Fatalf("missing histogram line %q\n%s", line, output)
		}
		if index <= previousIndex {
			t.Fatalf("histogram bucket %q is out of order\n%s", line, output)
		}
		previousIndex = index
	}

	countLine := `solguard_http_request_duration_seconds_count{route="/v1/simulate"} 4`
	if !strings.Contains(output, countLine) {
		t.Fatalf("missing histogram count line %q\n%s", countLine, output)
	}
	sumPrefix := `solguard_http_request_duration_seconds_sum{route="/v1/simulate"} `
	sumIndex := strings.Index(output, sumPrefix)
	if sumIndex < 0 {
		t.Fatalf("missing histogram sum line\n%s", output)
	}
	sumValue := strings.TrimSpace(strings.SplitN(output[sumIndex+len(sumPrefix):], "\n", 2)[0])
	parsedSum, err := strconv.ParseFloat(sumValue, 64)
	if err != nil {
		t.Fatalf("parse histogram sum %q: %v", sumValue, err)
	}
	if parsedSum < 6.3 || parsedSum > 6.4 {
		t.Fatalf("histogram sum = %v, want approximately 6.323", parsedSum)
	}
}

func TestPrometheusTextFormatting(t *testing.T) {
	if ContentType != "text/plain; version=0.0.4; charset=utf-8" {
		t.Fatalf("ContentType = %q, want Prometheus text format", ContentType)
	}

	registry := NewRegistry()
	registry.ObserveHTTPRequest("/v1/simulate?account_id=acct_secret_value", "SECRET-METHOD", 200, 25*time.Millisecond)
	registry.ObserveHTTPRequest(RouteHealth, "GET", 200, 1*time.Millisecond)
	registry.IncRateLimitRejection("enterprise-secret", 429)
	registry.IncWebhookOutcome("custom-secret")
	registry.IncEngineError(504)

	output := registry.Render()
	if !strings.HasSuffix(output, "\n") {
		t.Fatal("rendered metrics must end with a newline")
	}

	families := []string{
		"solguard_http_requests_total",
		"solguard_http_request_duration_seconds",
		"solguard_rate_limit_rejections_total",
		"solguard_billing_webhook_outcomes_total",
		"solguard_engine_errors_total",
	}
	for _, family := range families {
		if !strings.Contains(output, "# HELP "+family+" ") {
			t.Fatalf("missing HELP line for %s\n%s", family, output)
		}
		if !strings.Contains(output, "# TYPE "+family+" ") {
			t.Fatalf("missing TYPE line for %s\n%s", family, output)
		}
	}
	if !strings.Contains(output, "# TYPE solguard_http_request_duration_seconds histogram") {
		t.Fatalf("duration metric must be a histogram\n%s", output)
	}
	if !strings.Contains(output, "# TYPE solguard_http_requests_total counter") {
		t.Fatalf("request metric must be a counter\n%s", output)
	}
	if !strings.Contains(output, `solguard_rate_limit_rejections_total{tier="other",status="429"} 1`) {
		t.Fatalf("unexpected normalized rate-limit sample\n%s", output)
	}
	if !strings.Contains(output, `solguard_billing_webhook_outcomes_total{outcome="error"} 1`) {
		t.Fatalf("unexpected normalized webhook outcome sample\n%s", output)
	}
	if !strings.Contains(output, `solguard_engine_errors_total{status="504"} 1`) {
		t.Fatalf("missing engine error sample\n%s", output)
	}
	if !strings.Contains(output, `solguard_http_requests_total{route="other",method="OTHER",status="200"} 1`) {
		t.Fatalf("unexpected normalized request sample\n%s", output)
	}

	for _, forbidden := range []string{
		"acct_secret_value",
		"SECRET-METHOD",
		"enterprise-secret",
		"custom-secret",
		"/v1/simulate?",
	} {
		if strings.Contains(output, forbidden) {
			t.Fatalf("metrics output leaked high-cardinality value %q\n%s", forbidden, output)
		}
	}
}
