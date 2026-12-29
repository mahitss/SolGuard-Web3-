package main

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
)

const serviceName = "solguard-gateway"

type healthResponse struct {
	Service string `json:"service"`
	Status  string `json:"status"`
}

func newMux() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", handleHealth)
	return mux
}

func handleHealth(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	if err := json.NewEncoder(w).Encode(healthResponse{
		Service: serviceName,
		Status:  "ok",
	}); err != nil {
		log.Printf("write health response: %v", err)
	}
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	server := &http.Server{
		Addr:    ":" + port,
		Handler: newMux(),
	}

	log.Printf("%s listening on :%s", serviceName, port)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
