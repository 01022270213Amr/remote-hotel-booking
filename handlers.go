package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"remote-hotel-booking/models"
	"sort"
	"strconv"
	"strings"
	"time"
)

// GET /rooms or /rooms?available=true
func listRooms(w http.ResponseWriter, r *http.Request) {
	models.Mu.Lock()
	
	defer models.Mu.Unlock()
	
	list := []*models.Room{}
	
	for _, room := range models.Rooms {
		if r.URL.Query().Get("available") == "true" && !room.Available {
			continue
		}
		
		list = append(list, room)
	}
	
	sort.Slice(list, func(i, j int) bool {
		return list[i].Number < list[j].Number 
	})

	reply(w, 200, list)
}

// GET /rooms/101
func getRoom(w http.ResponseWriter, r *http.Request) {
	number, _ := strconv.Atoi(r.PathValue("number"))
	
	models.Mu.Lock()
	
	defer models.Mu.Unlock()
	
	room := models.Rooms[number]
	
	if room == nil {
		fail(w, 404, "room not found")
	
		return
	}
	
	reply(w, 200, room)
}

// GET /bookings
func listBookings(w http.ResponseWriter, r *http.Request) {
	models.Mu.Lock()
	
	defer models.Mu.Unlock()
	
	reply(w, 200, models.Bookings)
}

// GET /bookings/BK-001
func getBooking(w http.ResponseWriter, r *http.Request) {
	models.Mu.Lock()
	
	defer models.Mu.Unlock()
	
	b := findBooking(r.PathValue("id"))
	
	if b == nil {
		fail(w, 404, "booking not found")
	
		return
	}
	
	reply(w, 200, b)
}

// POST /bookings
func createBooking(w http.ResponseWriter, r *http.Request) {
	var b models.Booking
	
	if json.NewDecoder(r.Body).Decode(&b) != nil {
		fail(w, 400, "invalid JSON")
	
		return
	}
	
	if strings.TrimSpace(b.GuestName) == "" {
		fail(w, 400, "guest_name is required")
	
		return
	}
	
	if !strings.Contains(b.GuestEmail, "@") {
		fail(w, 400, "guest_email must be a valid email")
	
		return
	}

	in, err1 := time.Parse("2006-01-02", b.CheckIn)
	
	out, err2 := time.Parse("2006-01-02", b.CheckOut)
	
	if err1 != nil || err2 != nil {
		fail(w, 400, "dates must look like 2026-12-01")
	
		return
	}
	
	if !out.After(in) {
		fail(w, 400, "check_out must be after check_in")

		return
	}

	models.Mu.Lock()
	
	defer models.Mu.Unlock()

	room := models.Rooms[b.RoomNumber]
	
	if room == nil {
		fail(w, 404, "room not found")
		return
	}
	
	if !room.Available {
		fail(w, 409, "room is not available")
		return
	}

	b.Nights = int(out.Sub(in).Hours() / 24)
	
	b.ID = fmt.Sprintf("BK-%03d", len(models.Bookings)+1)
	
	b.TotalPrice = float64(b.Nights) * room.Price
	
	b.Status = "confirmed"
	
	room.Available = false
	
	models.Bookings = append(models.Bookings, &b)
	
	models.Save()
	
	reply(w, 201, b)
}

// POST /bookings/BK-001/cancel
func cancelBooking(w http.ResponseWriter, r *http.Request) {
	models.Mu.Lock()
	
	defer models.Mu.Unlock()
	
	b := findBooking(r.PathValue("id"))
	
	if b == nil {
		fail(w, 404, "booking not found")
		return
	}
	
	if b.Status == "cancelled" {
		fail(w, 409, "booking is already cancelled")
		return
	}
	
	b.Status = "cancelled"

	models.Rooms[b.RoomNumber].Available = true
	
	models.Save()
	
	reply(w, 200, b)
}

func findBooking(id string) *models.Booking {
	for _, b := range models.Bookings {
		if b.ID == id {
			return b
		}
	}
	
	return nil
}