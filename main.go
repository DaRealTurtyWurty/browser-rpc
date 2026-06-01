package main

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/hugolgst/rich-go/client"
)

type Activity struct {
	Type           string    `json:"type"`
	ClientID       string    `json:"clientId"`
	Site           string    `json:"site"`
	Title          string    `json:"title"`
	URL            string    `json:"url"`
	Details        string    `json:"details"`
	State          string    `json:"state"`
	LargeImageKey  string    `json:"largeImageKey"`
	LargeImageText string    `json:"largeImageText"`
	SmallImageKey  string    `json:"smallImageKey"`
	SmallImageText string    `json:"smallImageText"`
	Buttons        []Button  `json:"buttons"`
	Media          MediaInfo `json:"media"`
}

type Button struct {
	Label string `json:"label"`
	URL   string `json:"url"`
}

type MediaInfo struct {
	Channel        string `json:"channel"`
	Thumbnail      string `json:"thumbnail"`
	CurrentTime    int    `json:"currentTime"`
	Duration       int    `json:"duration"`
	StartTimestamp int64  `json:"startTimestamp"`
	EndTimestamp   int64  `json:"endTimestamp"`
	Paused         bool   `json:"paused"`
	IsLive         bool   `json:"isLive"`
}

var lastPresenceHadTimestamps bool
var activeClientID string

const defaultClientID = "1500572894747693327"

func connectDiscord(clientID string) error {
	if clientID == "" {
		clientID = defaultClientID
	}

	if activeClientID == clientID {
		return nil
	}

	if activeClientID != "" {
		client.Logout()
		lastPresenceHadTimestamps = false
	}

	err := client.Login(clientID)
	if err != nil {
		return err
	}

	activeClientID = clientID
	fmt.Fprintln(os.Stderr, "Connected to Discord RPC:", clientID)
	return nil
}

func parseActivity(data []byte) (Activity, error) {
	var activity Activity
	err := json.Unmarshal(data, &activity)
	return activity, err
}

func updatePresence(activity Activity) error {
	var timestamps *client.Timestamps
	activityType := client.ActivityTypePlaying
	largeImage := activity.LargeImageKey
	buttons := make([]*client.Button, 0, len(activity.Buttons))

	if err := connectDiscord(activity.ClientID); err != nil {
		return err
	}

	if activity.Site == "youtube" {
		activityType = client.ActivityTypeWatching
	}

	if largeImage == "" && activity.Media.Thumbnail != "" {
		largeImage = activity.Media.Thumbnail
	}

	if activity.Media.IsLive && activity.Media.StartTimestamp > 0 && !activity.Media.Paused {
		start := time.UnixMilli(activity.Media.StartTimestamp)
		timestamps = &client.Timestamps{
			Start: &start,
		}
	} else if activity.Media.StartTimestamp > 0 && activity.Media.EndTimestamp > 0 && !activity.Media.Paused {
		start := time.UnixMilli(activity.Media.StartTimestamp)
		end := time.UnixMilli(activity.Media.EndTimestamp)
		timestamps = &client.Timestamps{
			Start: &start,
			End:   &end,
		}
	} else if activity.Media.Duration > 0 && !activity.Media.Paused {
		now := time.Now()
		start := now.Add(-time.Duration(activity.Media.CurrentTime) * time.Second)
		timestamps = &client.Timestamps{
			Start: &start,
		}
	}

	for _, button := range activity.Buttons {
		if button.Label == "" || button.URL == "" {
			continue
		}

		buttons = append(buttons, &client.Button{
			Label: button.Label,
			Url:   button.URL,
		})
	}

	if lastPresenceHadTimestamps && timestamps == nil {
		if err := client.SetActivity(client.Activity{}); err != nil {
			return err
		}
	}

	err := client.SetActivity(client.Activity{
		Type:       activityType,
		Details:    activity.Details,
		State:      activity.State,
		LargeImage: largeImage,
		LargeText:  activity.LargeImageText,
		SmallImage: activity.SmallImageKey,
		SmallText:  activity.SmallImageText,
		Timestamps: timestamps,
		Buttons:    buttons,
	})

	if err == nil {
		lastPresenceHadTimestamps = timestamps != nil
	}

	return err
}

func clearPresence() error {
	if activeClientID == "" {
		return nil
	}

	if err := client.SetActivity(client.Activity{}); err != nil {
		return err
	}

	lastPresenceHadTimestamps = false
	return nil
}

func readNativeMessage(reader io.Reader) ([]byte, error) {
	var length uint32

	err := binary.Read(reader, binary.LittleEndian, &length)
	if err != nil {
		return nil, err
	}

	data := make([]byte, length)

	_, err = io.ReadFull(reader, data)
	if err != nil {
		return nil, err
	}

	return data, nil
}

func writeNativeMessage(writer io.Writer, msg any) error {
	data, err := json.Marshal(msg)
	if err != nil {
		return err
	}

	if err := binary.Write(writer, binary.LittleEndian, uint32(len(data))); err != nil {
		return err
	}

	if _, err := writer.Write(data); err != nil {
		return err
	}

	if flusher, ok := writer.(*os.File); ok {
		return flusher.Sync()
	}

	return nil
}

func activityKey(activity Activity) string {
	data, err := json.Marshal(activity)
	if err != nil {
		return ""
	}

	return string(data)
}

func debouncePresence(updates <-chan Activity, delay time.Duration) {
	var latest Activity
	var latestKey string
	var timer *time.Timer
	var timerC <-chan time.Time

	for {
		select {
		case activity := <-updates:
			if activity.URL == "" || activity.Title == "" {
				continue
			}

			key := activityKey(activity)
			if key == latestKey {
				continue
			}

			latest = activity
			latestKey = key

			if activity.Media.Duration > 0 || activity.Media.StartTimestamp > 0 || activity.Media.EndTimestamp > 0 {
				if timer != nil {
					timer.Stop()
					timer = nil
					timerC = nil
				}

				err := updatePresence(latest)
				if err != nil {
					fmt.Fprintln(os.Stderr, "Failed to update presence:", err)
				} else {
					fmt.Fprintln(os.Stderr, "Updated presence:", latest.Title)
				}

				continue
			}

			if timer != nil {
				timer.Stop()
			}

			timer = time.NewTimer(delay)
			timerC = timer.C
		case <-timerC:
			err := updatePresence(latest)
			if err != nil {
				fmt.Fprintln(os.Stderr, "Failed to update presence:", err)
			} else {
				fmt.Fprintln(os.Stderr, "Updated presence:", latest.Title)
			}

			timer = nil
			timerC = nil
		}
	}
}

func main() {
	defer client.Logout()

	activityChan := make(chan Activity)
	go debouncePresence(activityChan, 2*time.Second)

	for {
		data, err := readNativeMessage(os.Stdin)
		if err != nil {
			fmt.Fprintln(os.Stderr, "Read failed:", err)
			break
		}

		activity, err := parseActivity(data)
		if err != nil {
			fmt.Fprintln(os.Stderr, "Invalid JSON:", err)
			continue
		}

		if activity.Type == "CLEAR_ACTIVITY" {
			if err := clearPresence(); err != nil {
				fmt.Fprintln(os.Stderr, "Failed to clear presence:", err)
			} else {
				fmt.Fprintln(os.Stderr, "Cleared presence")
			}

			if err := writeNativeMessage(os.Stdout, map[string]any{
				"ok":      true,
				"cleared": true,
			}); err != nil {
				fmt.Fprintln(os.Stderr, "Failed to write response:", err)
			}

			continue
		}

		activityChan <- activity

		if err := writeNativeMessage(os.Stdout, map[string]any{
			"ok":     true,
			"queued": true,
			"title":  activity.Title,
		}); err != nil {
			fmt.Fprintln(os.Stderr, "Failed to write response:", err)
		}
	}
}
