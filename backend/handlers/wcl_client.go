package handlers

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

// App-level ("client credentials") access to the Warcraft Logs v2 API. This
// only sees public data. Private logs will need a user-linked token instead,
// kept separate from this one.

const (
	wclTokenURL  = "https://www.warcraftlogs.com/oauth/token"
	wclClientURL = "https://www.warcraftlogs.com/api/v2/client"
)

var (
	errWCLNotConfigured = errors.New("warcraft logs credentials not configured")
	errWCLUnauthorized  = errors.New("warcraft logs rejected the token")

	wclHTTP = &http.Client{Timeout: 15 * time.Second}

	wclTokenMu        sync.Mutex
	wclToken          string
	wclTokenExpiresAt time.Time
)

// wclAppToken returns a cached app token, fetching a new one when there's
// none or it expires within the hour. WCL app tokens last about a year.
func wclAppToken(forceRefresh bool) (string, error) {
	wclTokenMu.Lock()
	defer wclTokenMu.Unlock()

	if !forceRefresh && wclToken != "" && time.Until(wclTokenExpiresAt) > time.Hour {
		return wclToken, nil
	}

	clientID, secret := os.Getenv("WCL_CLIENT_ID"), os.Getenv("WCL_SECRET")
	if clientID == "" || secret == "" {
		return "", errWCLNotConfigured
	}

	req, err := http.NewRequest(http.MethodPost, wclTokenURL,
		strings.NewReader(url.Values{"grant_type": {"client_credentials"}}.Encode()))
	if err != nil {
		return "", err
	}
	req.SetBasicAuth(clientID, secret)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := wclHTTP.Do(req)
	if err != nil {
		return "", fmt.Errorf("wcl token request: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("wcl token request: status %d", resp.StatusCode)
	}

	var body struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int64  `json:"expires_in"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return "", fmt.Errorf("wcl token response: %w", err)
	}
	if body.AccessToken == "" {
		return "", errors.New("wcl token response: empty token")
	}

	wclToken = body.AccessToken
	wclTokenExpiresAt = time.Now().Add(time.Duration(body.ExpiresIn) * time.Second)
	return wclToken, nil
}

// wclQuery runs a GraphQL query against the public (client) endpoint and
// decodes `data` into out. A rejected token is refreshed and retried once.
func wclQuery(query string, variables map[string]any, out any) error {
	err := wclQueryOnce(query, variables, out, false)
	if errors.Is(err, errWCLUnauthorized) {
		err = wclQueryOnce(query, variables, out, true)
	}
	return err
}

func wclQueryOnce(query string, variables map[string]any, out any, forceRefresh bool) error {
	token, err := wclAppToken(forceRefresh)
	if err != nil {
		return err
	}

	payload, err := json.Marshal(map[string]any{"query": query, "variables": variables})
	if err != nil {
		return err
	}
	req, err := http.NewRequest(http.MethodPost, wclClientURL, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")

	resp, err := wclHTTP.Do(req)
	if err != nil {
		return fmt.Errorf("wcl query: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized {
		return errWCLUnauthorized
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return fmt.Errorf("wcl query: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("wcl query: status %d", resp.StatusCode)
	}

	var envelope struct {
		Data   json.RawMessage `json:"data"`
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
	}
	if err := json.Unmarshal(body, &envelope); err != nil {
		return fmt.Errorf("wcl query: decode: %w", err)
	}
	if len(envelope.Errors) > 0 {
		return fmt.Errorf("wcl query: %s", envelope.Errors[0].Message)
	}
	if out == nil {
		return nil
	}
	return json.Unmarshal(envelope.Data, out)
}
