//go:build localintegration

package main

import (
	"campuscharts/api/internal/localobjects"
	"crypto/tls"
	"crypto/x509"
	"net/http"
	"os"
)

// The disposable delivery sink has a fresh certificate on each run.
// Trust only that certificate in this opt-in worker process.
func init() {
	pem, err := os.ReadFile(os.Getenv("LOCAL_SINK_CERT"))
	roots := x509.NewCertPool()
	if err != nil || !roots.AppendCertsFromPEM(pem) {
		panic("missing local sink certificate")
	}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	transport.TLSClientConfig = &tls.Config{RootCAs: roots, MinVersion: tls.VersionTLS12}
	http.DefaultTransport = localobjects.Transport{Delivery: transport}
}
