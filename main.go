package main

import (
	"fmt"
	"net/http"
	"remote-hotel-booking/models"
)

func main() {
	models.Load() // Load data at startup

	mux := http.NewServeMux()
	mux.HandleFunc("GET /rooms", listRooms)
	mux.HandleFunc("GET /rooms/{number}", getRoom)
	mux.HandleFunc("GET /bookings", listBookings)
	mux.HandleFunc("POST /bookings", createBooking)
	mux.HandleFunc("GET /bookings/{id}", getBooking)
	mux.HandleFunc("POST /bookings/{id}/cancel", cancelBooking)
 
	fmt.Println("listening on http://localhost:3000")
	http.ListenAndServe(":3000", withCORS(mux))
}
