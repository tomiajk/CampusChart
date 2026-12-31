package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
)

// JSON encodes before committing the status so encoding errors can still
// produce a single, valid error response. Intended for bounded JSON results.
func JSON(w http.ResponseWriter, r *http.Request, status int, value any) {
	body, err := json.Marshal(value)
	if err != nil {
		Error(w, r, http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

// Error exposes only fixed client-safe codes. Internal errors stay out of
// the response, and clients can correlate a failure with its log record.
func Error(w http.ResponseWriter, r *http.Request, status int) {
	var code string
	switch status {
	case 400:
		code = "invalid_json"
	case 401:
		code = "unauthenticated"
	case 403:
		code = "forbidden"
	case 404:
		code = "not_found"
	case 405:
		code = "method_not_allowed"
	case 409:
		code = "conflict"
	case 413:
		code = "body_too_large"
	case 415:
		code = "unsupported_media_type"
	case 422:
		code = "invalid_input"
	case 429:
		code = "too_many_requests"
	case 503:
		code = "service_unavailable"
	case 504:
		code = "request_timeout"
	default:
		status, code = 500, "internal_error"
	}
	JSON(w, r, status, map[string]string{"code": code, "request_id": RequestID(r.Context())})
}

// ReadJSON decodes one JSON object into a fresh request struct. A false
// result means a response has already been written. Business validation
// belongs to the caller after decoding succeeds.
func ReadJSON[T any](w http.ResponseWriter, r *http.Request, dst *T, limit int64) bool {
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		Error(w, r, http.StatusUnsupportedMediaType)
		return false
	}
	body := http.MaxBytesReader(w, r.Body, limit)
	dec := json.NewDecoder(body)
	dec.DisallowUnknownFields()
	// Decode through a pointer to reject a top-level null instead of silently
	// accepting an untouched struct filled with zero values.
	var value *T
	err = dec.Decode(&value)
	if err == nil && value != nil {
		err = dec.Decode(new(json.RawMessage))
		if err == io.EOF {
			// Publish the decoded value only after ruling out trailing JSON.
			*dst = *value
			return true
		}
	}
	var large *http.MaxBytesError
	if errors.As(err, &large) {
		Error(w, r, http.StatusRequestEntityTooLarge)
	} else {
		Error(w, r, http.StatusBadRequest)
	}
	return false
}
