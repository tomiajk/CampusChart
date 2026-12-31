//go:build localintegration

package main

import (
	"campuscharts/api/internal/localobjects"
	"net/http"
)

func init() { http.DefaultTransport = localobjects.Transport{} }
