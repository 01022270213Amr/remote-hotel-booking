package models

import (
	"encoding/json"
	"fmt"
	"os"
	"sync"
)

type Room struct {
	Number    int     `json:"number"`
	Type      string  `json:"type"`
	Price     float64 `json:"price_per_night"`
	Available bool    `json:"available"`
}

type Booking struct {
	ID         string  `json:"id"`
	RoomNumber int     `json:"room_number"`
	GuestName  string  `json:"guest_name"`
	GuestEmail string  `json:"guest_email"`
	CheckIn    string  `json:"check_in"`
	CheckOut   string  `json:"check_out"`
	TotalPrice float64 `json:"total_price"`
	Status     string  `json:"status"`
	Nights     int     `json:"nights"`
}

const DataFile = "data.json"

var (
	Mu    sync.Mutex
	
	Rooms = map[int]*Room{
		101: {101, "single", 80, true},
		201: {201, "double", 120, true},
		301: {301, "suite", 250, true},
	}
	
	Bookings = []*Booking{}
)

// what we write to data.json
type fileData struct {
	Rooms    map[int]*Room `json:"rooms"`
	Bookings []*Booking    `json:"bookings"`
}

// Save writes rooms and bookings to data.json.
// Call it while holding Mu.
func Save() {
	//  Struct إلى JSON منسق
	b, err := json.MarshalIndent(fileData{Rooms, Bookings}, "", "  ")
	
	if err != nil {
		fmt.Println("save:", err)
	
		return
	}

	if err := os.WriteFile(DataFile, b, 0644); err != nil {
		fmt.Println("save:", err)
	}
}

// Load reads data.json at startup.
// If the file is missing or empty, the default rooms are kept and saved.
func Load() {
	b, err := os.ReadFile(DataFile)

	if err != nil || len(b) == 0 {
		Save()
	
		return
	}

	var d fileData

	// JSON إلى Struct
	if err := json.Unmarshal(b, &d); err != nil {
		fmt.Println("load:", err, "(using default rooms)")
	
		return
	}
	
	if d.Rooms != nil {
		Rooms = d.Rooms
	}
	
	if d.Bookings != nil {
		Bookings = d.Bookings
	}
}