// Package auth provides optional API key authentication for the gateway.
//
// Configured values are SHA-256 hex digests of accepted API keys so the
// gateway never needs to store or compare plaintext keys.
package auth

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"os"
	"strings"
)

// EnvVar names the comma-separated list of lowercase hex SHA-256 digests of
// accepted API keys. When unset or empty, authentication is disabled.
const EnvVar = "API_KEYS_SHA256"

const digestHexLength = sha256.Size * 2

// Authenticator verifies presented API keys against configured SHA-256
// digests. A nil or zero-value Authenticator disables authentication.
type Authenticator struct {
	digests [][sha256.Size]byte
}

// NewFromEnv parses EnvVar. It returns a disabled Authenticator when the
// variable is unset or empty and an error when it contains malformed digests.
func NewFromEnv() (*Authenticator, error) {
	return Parse(os.Getenv(EnvVar))
}

// Parse builds an Authenticator from a comma-separated list of lowercase hex
// SHA-256 digests. Empty input disables authentication.
func Parse(raw string) (*Authenticator, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return &Authenticator{}, nil
	}

	parts := strings.Split(trimmed, ",")
	digests := make([][sha256.Size]byte, 0, len(parts))
	for index, part := range parts {
		candidate := strings.TrimSpace(part)
		if len(candidate) != digestHexLength {
			return nil, fmt.Errorf(
				"%s: entry %d must be a %d-character lowercase hex SHA-256 digest",
				EnvVar, index+1, digestHexLength,
			)
		}
		for _, char := range candidate {
			if !((char >= '0' && char <= '9') || (char >= 'a' && char <= 'f')) {
				return nil, fmt.Errorf(
					"%s: entry %d must contain only lowercase hex characters",
					EnvVar, index+1,
				)
			}
		}
		decoded, err := hex.DecodeString(candidate)
		if err != nil {
			return nil, fmt.Errorf("%s: entry %d is not valid hex", EnvVar, index+1)
		}
		var digest [sha256.Size]byte
		copy(digest[:], decoded)
		digests = append(digests, digest)
	}

	return &Authenticator{digests: digests}, nil
}

// Enabled reports whether at least one API key digest is configured.
func (a *Authenticator) Enabled() bool {
	return a != nil && len(a.digests) > 0
}

// Authorize reports whether apiKey is accepted. Authentication is disabled
// when no digests are configured, in which case every request is authorized.
// Every configured digest is compared in constant time without short-circuiting.
func (a *Authenticator) Authorize(apiKey string) bool {
	if !a.Enabled() {
		return true
	}
	if apiKey == "" {
		return false
	}

	sum := sha256.Sum256([]byte(apiKey))
	matched := 0
	for i := range a.digests {
		matched |= subtle.ConstantTimeCompare(sum[:], a.digests[i][:])
	}
	return matched == 1
}
