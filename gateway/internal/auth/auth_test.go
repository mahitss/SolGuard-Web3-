package auth

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"testing"
)

func digestOf(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

func TestParseEmptyDisablesAuth(t *testing.T) {
	for _, raw := range []string{"", "   ", "\t\n"} {
		authenticator, err := Parse(raw)
		if err != nil {
			t.Fatalf("Parse(%q) error = %v, want nil", raw, err)
		}
		if authenticator.Enabled() {
			t.Fatalf("Parse(%q).Enabled() = true, want false", raw)
		}
		if !authenticator.Authorize("") || !authenticator.Authorize("anything") {
			t.Fatalf("disabled authenticator rejected requests for %q", raw)
		}
	}
}

func TestNilAuthenticatorIsDisabled(t *testing.T) {
	var authenticator *Authenticator
	if authenticator.Enabled() {
		t.Fatal("nil Authenticator Enabled() = true, want false")
	}
	if !authenticator.Authorize("") || !authenticator.Authorize("anything") {
		t.Fatal("nil Authenticator rejected a request")
	}
}

func TestParseAndAuthorizeSingleDigest(t *testing.T) {
	authenticator, err := Parse("  " + digestOf("secret-key") + "  ")
	if err != nil {
		t.Fatalf("Parse() error = %v", err)
	}
	if !authenticator.Enabled() {
		t.Fatal("Enabled() = false, want true")
	}
	if !authenticator.Authorize("secret-key") {
		t.Fatal("Authorize(valid key) = false, want true")
	}
	for _, invalid := range []string{"", "secret-key ", "secret-key2", "SECRET-KEY"} {
		if authenticator.Authorize(invalid) {
			t.Fatalf("Authorize(%q) = true, want false", invalid)
		}
	}
}

func TestParseAndAuthorizeMultipleDigests(t *testing.T) {
	first := digestOf("first-key")
	second := digestOf("second-key")
	authenticator, err := Parse(first + " , " + second)
	if err != nil {
		t.Fatalf("Parse() error = %v", err)
	}
	if !authenticator.Authorize("first-key") {
		t.Fatal("Authorize(first-key) = false, want true")
	}
	if !authenticator.Authorize("second-key") {
		t.Fatal("Authorize(second-key) = false, want true")
	}
	if authenticator.Authorize("third-key") {
		t.Fatal("Authorize(third-key) = true, want false")
	}
}

func TestParseRejectsMalformedDigests(t *testing.T) {
	valid := digestOf("secret-key")
	cases := map[string]string{
		"too short":      strings.Repeat("a", 63),
		"too long":       strings.Repeat("a", 65),
		"uppercase":      strings.ToUpper(valid),
		"non-hex":        "zz" + strings.Repeat("a", 62),
		"empty segment":  valid + ",," + valid,
		"trailing comma": valid + ",",
		"only comma":     ",",
		"prefix":         "0x" + strings.Repeat("a", 62),
	}

	for name, raw := range cases {
		t.Run(name, func(t *testing.T) {
			authenticator, err := Parse(raw)
			if err == nil {
				t.Fatalf("Parse(%q) error = nil, want validation error", raw)
			}
			if authenticator != nil {
				t.Fatalf("Parse(%q) authenticator = %#v, want nil", raw, authenticator)
			}
			if !strings.Contains(err.Error(), EnvVar) {
				t.Fatalf("error %q does not mention %s", err, EnvVar)
			}
		})
	}
}

func TestNewFromEnv(t *testing.T) {
	key := "environment-key"
	t.Setenv(EnvVar, digestOf(key))

	authenticator, err := NewFromEnv()
	if err != nil {
		t.Fatalf("NewFromEnv() error = %v", err)
	}
	if !authenticator.Enabled() {
		t.Fatal("Enabled() = false, want true")
	}
	if !authenticator.Authorize(key) {
		t.Fatal("Authorize(environment key) = false, want true")
	}
	if authenticator.Authorize("wrong-key") {
		t.Fatal("Authorize(wrong-key) = true, want false")
	}
}

func TestNewFromEnvUnsetDisablesAuth(t *testing.T) {
	t.Setenv(EnvVar, "")

	authenticator, err := NewFromEnv()
	if err != nil {
		t.Fatalf("NewFromEnv() error = %v", err)
	}
	if authenticator.Enabled() {
		t.Fatal("Enabled() = true, want false")
	}
}

func TestNewFromEnvRejectsMalformedValue(t *testing.T) {
	t.Setenv(EnvVar, "not-a-digest")

	authenticator, err := NewFromEnv()
	if err == nil {
		t.Fatal("NewFromEnv() error = nil, want validation error")
	}
	if authenticator != nil {
		t.Fatalf("NewFromEnv() authenticator = %#v, want nil", authenticator)
	}
}
