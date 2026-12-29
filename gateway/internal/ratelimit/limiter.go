// Package ratelimit implements a thread-safe in-memory sliding-window limiter.
package ratelimit

import (
	"sync"
	"time"
)

const (
	// DefaultLimit is the default number of requests allowed per window.
	DefaultLimit = 60
	// DefaultWindow is the default sliding window duration.
	DefaultWindow = 60 * time.Second
)

// Limiter is a per-key sliding-window rate limiter. It is safe for concurrent
// use. Each key keeps the timestamps of accepted requests inside the active
// window.
type Limiter struct {
	mu        sync.Mutex
	limit     int
	window    time.Duration
	clients   map[string][]time.Time
	now       func() time.Time
	lastSweep time.Time
}

// Decision is the outcome of one rate-limit check.
type Decision struct {
	Allowed    bool
	Remaining  int
	RetryAfter time.Duration
}

// New creates a limiter allowing limit requests per window for each key.
// Non-positive limit or window values fall back to DefaultLimit/DefaultWindow.
func New(limit int, window time.Duration) *Limiter {
	if limit <= 0 {
		limit = DefaultLimit
	}
	if window <= 0 {
		window = DefaultWindow
	}

	now := time.Now
	return &Limiter{
		limit:     limit,
		window:    window,
		clients:   make(map[string][]time.Time),
		now:       now,
		lastSweep: now(),
	}
}

// Allow records one request for key if it fits inside the sliding window.
// When denied, RetryAfter is the time until the oldest request in the window
// expires and a slot opens.
func (l *Limiter) Allow(key string) Decision {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
	cutoff := now.Add(-l.window)
	l.sweepLocked(now, cutoff)

	timestamps := prune(l.clients[key], cutoff)
	if len(timestamps) >= l.limit {
		l.storeLocked(key, timestamps)
		retryAfter := timestamps[0].Add(l.window).Sub(now)
		if retryAfter < 0 {
			retryAfter = 0
		}
		return Decision{
			Allowed:    false,
			Remaining:  0,
			RetryAfter: retryAfter,
		}
	}

	timestamps = append(timestamps, now)
	l.storeLocked(key, timestamps)
	return Decision{
		Allowed:   true,
		Remaining: l.limit - len(timestamps),
	}
}

// sweepLocked periodically removes stale keys so idle or rotating keys do not
// accumulate forever. The caller must hold l.mu.
func (l *Limiter) sweepLocked(now, cutoff time.Time) {
	if now.Sub(l.lastSweep) < l.window {
		return
	}
	for key, timestamps := range l.clients {
		l.storeLocked(key, prune(timestamps, cutoff))
	}
	l.lastSweep = now
}

func (l *Limiter) storeLocked(key string, timestamps []time.Time) {
	if len(timestamps) == 0 {
		delete(l.clients, key)
		return
	}
	l.clients[key] = timestamps
}

func prune(timestamps []time.Time, cutoff time.Time) []time.Time {
	firstActive := 0
	for firstActive < len(timestamps) && !timestamps[firstActive].After(cutoff) {
		firstActive++
	}
	if firstActive == 0 {
		return timestamps
	}
	if firstActive >= len(timestamps) {
		return nil
	}

	pruned := make([]time.Time, len(timestamps)-firstActive)
	copy(pruned, timestamps[firstActive:])
	return pruned
}
