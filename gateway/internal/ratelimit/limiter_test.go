package ratelimit

import (
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func newTestLimiter(limit int, window time.Duration, initial time.Time) (*Limiter, *time.Time) {
	now := initial
	limiter := New(limit, window)
	limiter.now = func() time.Time { return now }
	limiter.lastSweep = now
	return limiter, &now
}

func TestAllowSlidingWindow(t *testing.T) {
	t0 := time.Date(2026, 12, 29, 10, 0, 0, 0, time.UTC)
	limiter, now := newTestLimiter(2, time.Minute, t0)

	first := limiter.Allow("client-a")
	if !first.Allowed || first.Remaining != 1 {
		t.Fatalf("first = %+v, want allowed with remaining 1", first)
	}

	*now = t0.Add(10 * time.Second)
	second := limiter.Allow("client-a")
	if !second.Allowed || second.Remaining != 0 {
		t.Fatalf("second = %+v, want allowed with remaining 0", second)
	}

	*now = t0.Add(11 * time.Second)
	third := limiter.Allow("client-a")
	if third.Allowed {
		t.Fatalf("third = %+v, want denied", third)
	}
	if third.Remaining != 0 {
		t.Fatalf("third remaining = %d, want 0", third.Remaining)
	}
	if third.RetryAfter != 49*time.Second {
		t.Fatalf("third retryAfter = %v, want 49s", third.RetryAfter)
	}

	// At t0+60s the first request (t0) has left the window, so one slot opens.
	*now = t0.Add(60 * time.Second)
	fourth := limiter.Allow("client-a")
	if !fourth.Allowed || fourth.Remaining != 0 {
		t.Fatalf("fourth = %+v, want allowed with remaining 0", fourth)
	}

	// The t0+10s request is still inside the window; a third active request is
	// rejected until t0+70s.
	*now = t0.Add(61 * time.Second)
	fifth := limiter.Allow("client-a")
	if fifth.Allowed {
		t.Fatalf("fifth = %+v, want denied", fifth)
	}
	if fifth.RetryAfter != 9*time.Second {
		t.Fatalf("fifth retryAfter = %v, want 9s", fifth.RetryAfter)
	}

	*now = t0.Add(70 * time.Second)
	sixth := limiter.Allow("client-a")
	if !sixth.Allowed {
		t.Fatalf("sixth = %+v, want allowed at exact window boundary", sixth)
	}
}

func TestAllowPerKeyIsolation(t *testing.T) {
	t0 := time.Date(2026, 12, 29, 10, 0, 0, 0, time.UTC)
	limiter, _ := newTestLimiter(1, time.Minute, t0)

	if !limiter.Allow("client-a").Allowed {
		t.Fatal("first client-a request should be allowed")
	}
	if limiter.Allow("client-a").Allowed {
		t.Fatal("second client-a request should be denied")
	}
	if !limiter.Allow("client-b").Allowed {
		t.Fatal("client-b should have an independent bucket")
	}
}

func TestConcurrentAccessIsSafeAndExact(t *testing.T) {
	limiter := New(100, time.Minute)

	const totalRequests = 500
	var (
		allowed atomic.Int64
		denied  atomic.Int64
		wg      sync.WaitGroup
	)
	wg.Add(totalRequests)
	for range totalRequests {
		go func() {
			defer wg.Done()
			if limiter.Allow("shared-client").Allowed {
				allowed.Add(1)
			} else {
				denied.Add(1)
			}
		}()
	}
	wg.Wait()

	if allowed.Load() != 100 {
		t.Fatalf("allowed = %d, want 100", allowed.Load())
	}
	if denied.Load() != totalRequests-100 {
		t.Fatalf("denied = %d, want %d", denied.Load(), totalRequests-100)
	}
}

func TestDefaultsAppliedForNonPositiveConfiguration(t *testing.T) {
	limiter := New(0, 0)
	if limiter.limit != DefaultLimit {
		t.Fatalf("limit = %d, want %d", limiter.limit, DefaultLimit)
	}
	if limiter.window != DefaultWindow {
		t.Fatalf("window = %v, want %v", limiter.window, DefaultWindow)
	}
}

func TestSweepRemovesStaleKeys(t *testing.T) {
	t0 := time.Date(2026, 12, 29, 10, 0, 0, 0, time.UTC)
	limiter, now := newTestLimiter(5, time.Minute, t0)

	limiter.Allow("stale-a")
	limiter.Allow("stale-b")

	*now = t0.Add(2 * time.Minute)
	limiter.Allow("fresh")

	limiter.mu.Lock()
	defer limiter.mu.Unlock()
	if len(limiter.clients) != 1 {
		t.Fatalf("clients = %d, want 1 after sweep", len(limiter.clients))
	}
	if _, ok := limiter.clients["fresh"]; !ok {
		t.Fatal("fresh key missing after sweep")
	}
}
