// Package metrics provides a small, standard-library-only Prometheus text
// exposition registry for the SolGuard gateway.
//
// The registry intentionally accepts only normalized, low-cardinality label
// values. Request paths, client IPs, API keys, account IDs, event IDs, and
// request bodies are never stored or emitted.
package metrics

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ContentType is the Prometheus text exposition format content type.
const ContentType = "text/plain; version=0.0.4; charset=utf-8"

// Fixed low-cardinality route labels.
const (
	RouteHealth         = "/health"
	RouteSimulate       = "/v1/simulate"
	RouteDecodeEvaluate = "/v1/decode-evaluate"
	RouteBillingStatus  = "/v1/billing/status"
	RouteDodoWebhook    = "/webhooks/dodo"
	RouteMetrics        = "/metrics"
	RouteOther          = "other"
)

// Fixed rate-limit tier labels.
const (
	TierFree  = "free"
	TierPro   = "pro"
	TierOther = "other"
)

// Fixed billing webhook outcome labels.
const (
	WebhookOutcomeProcessed        = "processed"
	WebhookOutcomeDuplicate        = "duplicate"
	WebhookOutcomeIgnored          = "ignored"
	WebhookOutcomeInvalidSignature = "invalid_signature"
	WebhookOutcomeError            = "error"
)

const methodOther = "OTHER"

// requestDurationBuckets is the fixed histogram bucket upper bound list in
// seconds. Prometheus +Inf is derived from the histogram count at render time.
var requestDurationBuckets = [...]float64{
	0.005,
	0.01,
	0.025,
	0.05,
	0.1,
	0.25,
	0.5,
	1,
	2.5,
	5,
	10,
}

type httpRequestLabels struct {
	route  string
	method string
	status string
}

type rateLimitLabels struct {
	tier   string
	status string
}

type histogram struct {
	buckets []uint64
	count   uint64
	sum     float64
}

// Registry is a concurrency-safe collection of gateway counters and request
// duration histograms. The zero value is ready to use after lazy initialization;
// prefer NewRegistry.
type Registry struct {
	mu                   sync.Mutex
	httpRequests         map[httpRequestLabels]uint64
	httpRequestDurations map[string]*histogram
	rateLimitRejections  map[rateLimitLabels]uint64
	webhookOutcomes      map[string]uint64
	engineErrors         map[string]uint64
}

// NewRegistry returns an initialized Registry.
func NewRegistry() *Registry {
	return &Registry{
		httpRequests:         make(map[httpRequestLabels]uint64),
		httpRequestDurations: make(map[string]*histogram),
		rateLimitRejections:  make(map[rateLimitLabels]uint64),
		webhookOutcomes:      make(map[string]uint64),
		engineErrors:         make(map[string]uint64),
	}
}

func (r *Registry) ensureReadyLocked() {
	if r.httpRequests == nil {
		r.httpRequests = make(map[httpRequestLabels]uint64)
	}
	if r.httpRequestDurations == nil {
		r.httpRequestDurations = make(map[string]*histogram)
	}
	if r.rateLimitRejections == nil {
		r.rateLimitRejections = make(map[rateLimitLabels]uint64)
	}
	if r.webhookOutcomes == nil {
		r.webhookOutcomes = make(map[string]uint64)
	}
	if r.engineErrors == nil {
		r.engineErrors = make(map[string]uint64)
	}
}

// NormalizeRoute maps any request path to one of the fixed low-cardinality
// route labels. Unknown paths are always collapsed to RouteOther.
func NormalizeRoute(path string) string {
	switch path {
	case RouteHealth:
		return RouteHealth
	case RouteSimulate:
		return RouteSimulate
	case RouteDecodeEvaluate:
		return RouteDecodeEvaluate
	case RouteBillingStatus:
		return RouteBillingStatus
	case RouteDodoWebhook:
		return RouteDodoWebhook
	case RouteMetrics:
		return RouteMetrics
	default:
		return RouteOther
	}
}

// NormalizeMethod maps an HTTP method to a fixed low-cardinality label.
func NormalizeMethod(method string) string {
	switch strings.ToUpper(strings.TrimSpace(method)) {
	case "GET":
		return "GET"
	case "POST":
		return "POST"
	case "PUT":
		return "PUT"
	case "PATCH":
		return "PATCH"
	case "DELETE":
		return "DELETE"
	case "HEAD":
		return "HEAD"
	case "OPTIONS":
		return "OPTIONS"
	default:
		return methodOther
	}
}

// NormalizeStatus maps an HTTP status code to a fixed label.
func NormalizeStatus(status int) string {
	if status < 100 || status > 599 {
		return RouteOther
	}
	return strconv.Itoa(status)
}

// NormalizeTier maps a rate-limit tier to free, pro, or other.
func NormalizeTier(tier string) string {
	switch strings.ToLower(strings.TrimSpace(tier)) {
	case TierFree:
		return TierFree
	case TierPro:
		return TierPro
	default:
		return TierOther
	}
}

// NormalizeWebhookOutcome maps an outcome to a fixed billing webhook label.
func NormalizeWebhookOutcome(outcome string) string {
	switch strings.ToLower(strings.TrimSpace(outcome)) {
	case WebhookOutcomeProcessed:
		return WebhookOutcomeProcessed
	case WebhookOutcomeDuplicate:
		return WebhookOutcomeDuplicate
	case WebhookOutcomeIgnored:
		return WebhookOutcomeIgnored
	case WebhookOutcomeInvalidSignature:
		return WebhookOutcomeInvalidSignature
	case WebhookOutcomeError:
		return WebhookOutcomeError
	default:
		return WebhookOutcomeError
	}
}

// ObserveHTTPRequest records an HTTP request total and duration observation.
// path is normalized to a fixed route label before storage.
func (r *Registry) ObserveHTTPRequest(path, method string, status int, duration time.Duration) {
	if r == nil {
		return
	}
	route := NormalizeRoute(path)
	methodLabel := NormalizeMethod(method)
	statusLabel := NormalizeStatus(status)
	seconds := duration.Seconds()
	if seconds < 0 {
		seconds = 0
	}

	r.mu.Lock()
	defer r.mu.Unlock()
	r.ensureReadyLocked()

	r.httpRequests[httpRequestLabels{
		route:  route,
		method: methodLabel,
		status: statusLabel,
	}]++

	h := r.httpRequestDurations[route]
	if h == nil {
		h = &histogram{buckets: make([]uint64, len(requestDurationBuckets))}
		r.httpRequestDurations[route] = h
	}
	h.count++
	h.sum += seconds
	for i, upper := range requestDurationBuckets {
		if seconds <= upper {
			h.buckets[i]++
		}
	}
}

// IncRateLimitRejection increments the rejection counter for a tier and status.
func (r *Registry) IncRateLimitRejection(tier string, status int) {
	if r == nil {
		return
	}
	key := rateLimitLabels{
		tier:   NormalizeTier(tier),
		status: NormalizeStatus(status),
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.ensureReadyLocked()
	r.rateLimitRejections[key]++
}

// IncWebhookOutcome increments the billing webhook outcome counter.
func (r *Registry) IncWebhookOutcome(outcome string) {
	if r == nil {
		return
	}
	label := NormalizeWebhookOutcome(outcome)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.ensureReadyLocked()
	r.webhookOutcomes[label]++
}

// IncEngineError increments the upstream engine error counter for a status.
func (r *Registry) IncEngineError(status int) {
	if r == nil {
		return
	}
	label := NormalizeStatus(status)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.ensureReadyLocked()
	r.engineErrors[label]++
}

// Render returns the registry snapshot in Prometheus text exposition format.
func (r *Registry) Render() string {
	if r == nil {
		return NewRegistry().Render()
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.ensureReadyLocked()

	var b strings.Builder

	b.WriteString("# HELP solguard_http_requests_total Total number of HTTP requests handled by the gateway.\n")
	b.WriteString("# TYPE solguard_http_requests_total counter\n")
	requestKeys := make([]httpRequestLabels, 0, len(r.httpRequests))
	for key := range r.httpRequests {
		requestKeys = append(requestKeys, key)
	}
	sort.Slice(requestKeys, func(i, j int) bool {
		if requestKeys[i].route != requestKeys[j].route {
			return requestKeys[i].route < requestKeys[j].route
		}
		if requestKeys[i].method != requestKeys[j].method {
			return requestKeys[i].method < requestKeys[j].method
		}
		return requestKeys[i].status < requestKeys[j].status
	})
	for _, key := range requestKeys {
		fmt.Fprintf(
			&b,
			"solguard_http_requests_total{route=\"%s\",method=\"%s\",status=\"%s\"} %d\n",
			escapeLabelValue(key.route),
			escapeLabelValue(key.method),
			escapeLabelValue(key.status),
			r.httpRequests[key],
		)
	}

	b.WriteString("\n# HELP solguard_http_request_duration_seconds HTTP request duration in seconds by route.\n")
	b.WriteString("# TYPE solguard_http_request_duration_seconds histogram\n")
	routes := make([]string, 0, len(r.httpRequestDurations))
	for route := range r.httpRequestDurations {
		routes = append(routes, route)
	}
	sort.Strings(routes)
	for _, route := range routes {
		h := r.httpRequestDurations[route]
		escapedRoute := escapeLabelValue(route)
		for i, upper := range requestDurationBuckets {
			fmt.Fprintf(
				&b,
				"solguard_http_request_duration_seconds_bucket{route=\"%s\",le=\"%s\"} %d\n",
				escapedRoute,
				formatFloat(upper),
				h.buckets[i],
			)
		}
		fmt.Fprintf(
			&b,
			"solguard_http_request_duration_seconds_bucket{route=\"%s\",le=\"+Inf\"} %d\n",
			escapedRoute,
			h.count,
		)
		fmt.Fprintf(
			&b,
			"solguard_http_request_duration_seconds_sum{route=\"%s\"} %s\n",
			escapedRoute,
			formatFloat(h.sum),
		)
		fmt.Fprintf(
			&b,
			"solguard_http_request_duration_seconds_count{route=\"%s\"} %d\n",
			escapedRoute,
			h.count,
		)
	}

	b.WriteString("\n# HELP solguard_rate_limit_rejections_total Total number of rate-limited requests by tier and status.\n")
	b.WriteString("# TYPE solguard_rate_limit_rejections_total counter\n")
	rateKeys := make([]rateLimitLabels, 0, len(r.rateLimitRejections))
	for key := range r.rateLimitRejections {
		rateKeys = append(rateKeys, key)
	}
	sort.Slice(rateKeys, func(i, j int) bool {
		if rateKeys[i].tier != rateKeys[j].tier {
			return rateKeys[i].tier < rateKeys[j].tier
		}
		return rateKeys[i].status < rateKeys[j].status
	})
	for _, key := range rateKeys {
		fmt.Fprintf(
			&b,
			"solguard_rate_limit_rejections_total{tier=\"%s\",status=\"%s\"} %d\n",
			escapeLabelValue(key.tier),
			escapeLabelValue(key.status),
			r.rateLimitRejections[key],
		)
	}

	b.WriteString("\n# HELP solguard_billing_webhook_outcomes_total Total number of Dodo billing webhook outcomes.\n")
	b.WriteString("# TYPE solguard_billing_webhook_outcomes_total counter\n")
	outcomes := make([]string, 0, len(r.webhookOutcomes))
	for outcome := range r.webhookOutcomes {
		outcomes = append(outcomes, outcome)
	}
	sort.Strings(outcomes)
	for _, outcome := range outcomes {
		fmt.Fprintf(
			&b,
			"solguard_billing_webhook_outcomes_total{outcome=\"%s\"} %d\n",
			escapeLabelValue(outcome),
			r.webhookOutcomes[outcome],
		)
	}

	b.WriteString("\n# HELP solguard_engine_errors_total Total number of upstream engine errors by HTTP status.\n")
	b.WriteString("# TYPE solguard_engine_errors_total counter\n")
	statuses := make([]string, 0, len(r.engineErrors))
	for status := range r.engineErrors {
		statuses = append(statuses, status)
	}
	sort.Strings(statuses)
	for _, status := range statuses {
		fmt.Fprintf(
			&b,
			"solguard_engine_errors_total{status=\"%s\"} %d\n",
			escapeLabelValue(status),
			r.engineErrors[status],
		)
	}

	return b.String()
}

func formatFloat(value float64) string {
	return strconv.FormatFloat(value, 'g', -1, 64)
}

func escapeLabelValue(value string) string {
	if !strings.ContainsAny(value, "\\\"\n") {
		return value
	}
	return strings.NewReplacer(
		"\\", "\\\\",
		"\"", "\\\"",
		"\n", "\\n",
	).Replace(value)
}
