const API = "http://localhost:3000";

document.addEventListener("DOMContentLoaded", function () {
    const pages = document.querySelectorAll(".page");
    const roomCache = {}; // room number -> room, used for the live price preview

    // ---------- helpers ----------
    const $ = (id) => document.getElementById(id);
    const money = (n) => "$" + Number(n).toFixed(2);

    function esc(text) {
        const d = document.createElement("div");
        d.textContent = text;
        return d.innerHTML;
    }

    function alertBox(type, message) {
        return '<div class="alert alert-' + type + '">' + esc(message) + "</div>";
    }

    // Calls the Go API. Throws an Error whose message is safe to show to the user.
    async function api(path, options) {
        let res;
        try {
            res = await fetch(API + path, options);
        } catch (e) {
            throw new Error("Cannot reach the server. Is the Go API running on " + API + "?");
        }
        const body = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(body.error || "Request failed (" + res.status + ")");
        return body;
    }

    function nightsBetween(checkIn, checkOut) {
        return Math.round((new Date(checkOut) - new Date(checkIn)) / 86400000);
    }

    // ---------- navigation ----------
    function showPage(pageId, updateUrl = true) {
        if (!Array.from(pages).some(function (p) { return p.id === pageId; })) pageId = "Home";

        pages.forEach(function (p) { p.classList.toggle("d-none", p.id !== pageId); });
        document.querySelectorAll(".nav-link[data-page]").forEach(function (link) {
            link.classList.toggle("active", link.dataset.page === pageId);
        });
        localStorage.setItem("currentPage", pageId);

        if (updateUrl && location.hash !== "#" + pageId) {
            history.pushState({ page: pageId }, "", "#" + pageId);
        }
        if (updateUrl) window.scrollTo(0, 0);

        if (pageId === "Rooms") loadRooms();
        if (pageId === "Admin") loadAdmin();
    }

    // One listener handles every [data-page] element, including buttons created later.
    document.addEventListener("click", function (event) {
        const bookBtn = event.target.closest("[data-book-room]");
        if (bookBtn) {
            $("roomId").value = bookBtn.dataset.bookRoom;
            showPage("BookingRoom");
            updatePrice();
            return;
        }
        const cancelBtn = event.target.closest("[data-cancel]");
        if (cancelBtn) {
            cancelBooking(cancelBtn.dataset.cancel);
            return;
        }
        const link = event.target.closest("[data-page]");
        if (link) {
            event.preventDefault();
            showPage(link.dataset.page);
        }
    });

    // Browser back / forward buttons
    window.addEventListener("popstate", function () {
        showPage(location.hash.replace("#", "") || "Home", false);
    });

    // ---------- rooms ----------
    async function loadRooms() {
        const list = $("roomsList");
        const msg = $("roomsMessage");
        const query = $("availableOnly").checked ? "?available=true" : "";
        list.innerHTML = "";
        msg.innerHTML = '<p class="text-muted">Loading rooms...</p>';
        try {
            const rooms = await api("/rooms" + query);
            rooms.forEach(function (r) { roomCache[r.number] = r; });
            msg.innerHTML = rooms.length ? "" : alertBox("warning", "No rooms to show.");
            list.innerHTML = rooms.map(roomCard).join("");
        } catch (e) {
            msg.innerHTML = alertBox("danger", e.message);
        }
    }

    function roomCard(r) {
        const badge = r.available
            ? '<span class="badge bg-success">Available</span>'
            : '<span class="badge bg-secondary">Booked</span>';
        const button = r.available
            ? '<button class="btn btn-primary" data-book-room="' + r.number + '">Book Now</button>'
            : '<button class="btn btn-secondary" disabled>Unavailable</button>';
        return '<div class="col-12 col-md-6 col-lg-4"><div class="card h-100 shadow-sm"><div class="card-body">' +
            '<h5 class="card-title">Room ' + r.number + " " + badge + "</h5>" +
            '<p class="card-text text-capitalize">' + esc(r.type) + " room</p>" +
            '<p class="text-success fw-bold">' + money(r.price_per_night) + " / night</p>" +
            button + "</div></div></div>";
    }

    $("availableOnly").addEventListener("change", loadRooms);

    // ---------- booking form ----------
    const today = new Date().toISOString().slice(0, 10);
    $("checkIn").min = today;
    $("checkOut").min = today;

    // Live price estimate: nights x price per night (the server calculates the real total).
    async function updatePrice() {
        const box = $("pricePreview");
        const number = $("roomId").value;
        const checkIn = $("checkIn").value;
        const checkOut = $("checkOut").value;
        box.innerHTML = "";
        if (!number || !checkIn || !checkOut) return;

        const nights = nightsBetween(checkIn, checkOut);
        if (nights <= 0) {
            box.innerHTML = alertBox("warning", "Check-out must be after check-in.");
            return;
        }
        if (!roomCache[number]) {
            try {
                roomCache[number] = await api("/rooms/" + encodeURIComponent(number));
            } catch (e) {
                box.innerHTML = alertBox("warning", e.message);
                return;
            }
        }
        const room = roomCache[number];
        box.innerHTML = '<div class="alert alert-info mb-0">' + nights + " night(s) x " +
            money(room.price_per_night) + " = <strong>" + money(nights * room.price_per_night) + "</strong></div>";
    }

    ["roomId", "checkIn", "checkOut"].forEach(function (id) {
        $(id).addEventListener("change", updatePrice);
    });

    $("bookingForm").addEventListener("submit", async function (event) {
        event.preventDefault();
        const result = $("bookingResult");
        const payload = {
            room_number: Number($("roomId").value),
            guest_name: $("guestName").value.trim(),
            guest_email: $("guestEmail").value.trim(),
            check_in: $("checkIn").value,
            check_out: $("checkOut").value
        };

        if (!payload.check_in || !payload.check_out || payload.check_out <= payload.check_in) {
            result.innerHTML = alertBox("danger", "Check-out must be after check-in.");
            return;
        }

        const button = event.target.querySelector("button[type=submit]");
        button.disabled = true;
        result.innerHTML = '<p class="text-muted">Creating your booking...</p>';
        try {
            const b = await api("/bookings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            result.innerHTML = '<div class="alert alert-success"><h5 class="alert-heading">Booking confirmed!</h5>' +
                "<p class=\"mb-1\">Your booking ID: <strong>" + esc(b.id) + "</strong> (save it to look up or cancel later)</p>" +
                "<p class=\"mb-1\">Room " + b.room_number + ", " + esc(b.check_in) + " to " + esc(b.check_out) +
                " (" + b.nights + " nights)</p>" +
                "<p class=\"mb-0\">Total: <strong>" + money(b.total_price) + "</strong></p></div>";
            event.target.reset();
            $("pricePreview").innerHTML = "";
            $("lookupId").value = b.id;
            delete roomCache[b.room_number];
        } catch (e) {
            result.innerHTML = alertBox("danger", e.message);
        } finally {
            button.disabled = false;
        }
    });

    // ---------- lookup & cancel ----------
    function bookingCard(b) {
        const confirmed = b.status === "confirmed";
        const badge = '<span class="badge ' + (confirmed ? "bg-success" : "bg-secondary") + '">' + esc(b.status) + "</span>";
        const cancel = confirmed
            ? '<button class="btn btn-outline-danger mt-2" data-cancel="' + esc(b.id) + '">Cancel booking</button>'
            : "";
        return '<div class="card shadow-sm" style="max-width: 500px;"><div class="card-body">' +
            '<h5 class="card-title">' + esc(b.id) + " " + badge + "</h5>" +
            "<p class=\"mb-1\">Guest: " + esc(b.guest_name) + " (" + esc(b.guest_email) + ")</p>" +
            "<p class=\"mb-1\">Room " + b.room_number + "</p>" +
            "<p class=\"mb-1\">" + esc(b.check_in) + " to " + esc(b.check_out) + " (" + b.nights + " nights)</p>" +
            "<p class=\"fw-bold mb-0\">Total: " + money(b.total_price) + "</p>" + cancel + "</div></div>";
    }

    async function showBooking(id) {
        const out = $("lookupResult");
        out.innerHTML = '<p class="text-muted">Looking up...</p>';
        try {
            out.innerHTML = bookingCard(await api("/bookings/" + encodeURIComponent(id)));
        } catch (e) {
            out.innerHTML = alertBox("danger", e.message);
        }
    }

    $("lookupForm").addEventListener("submit", function (event) {
        event.preventDefault();
        showBooking($("lookupId").value.trim().toUpperCase());
    });

    async function cancelBooking(id) {
        if (!confirm("Cancel booking " + id + "?")) return;
        try {
            await api("/bookings/" + encodeURIComponent(id) + "/cancel", { method: "POST" });
            Object.keys(roomCache).forEach(function (k) { delete roomCache[k]; });
            await showBooking(id);
            if (!$("Admin").classList.contains("d-none")) loadAdmin();
        } catch (e) {
            $("lookupResult").innerHTML = alertBox("danger", e.message);
        }
    }

    // ---------- admin ----------
    async function loadAdmin() {
        const box = $("adminContent");
        box.innerHTML = '<p class="text-muted">Loading...</p>';
        try {
            const [rooms, bookings] = await Promise.all([api("/rooms"), api("/bookings")]);
            const confirmed = bookings.filter(function (b) { return b.status === "confirmed"; });
            const revenue = confirmed.reduce(function (sum, b) { return sum + b.total_price; }, 0);
            const free = rooms.filter(function (r) { return r.available; }).length;

            const stat = function (label, value) {
                return '<div class="col-6 col-md-3"><div class="card text-center shadow-sm"><div class="card-body">' +
                    '<div class="fs-3 fw-bold">' + value + '</div><div class="text-muted">' + label + "</div></div></div></div>";
            };
            const roomRows = rooms.map(function (r) {
                return "<tr><td>" + r.number + '</td><td class="text-capitalize">' + esc(r.type) + "</td><td>" +
                    money(r.price_per_night) + "</td><td>" + (r.available ? "Available" : "Booked") + "</td></tr>";
            }).join("");
            const bookingRows = bookings.map(function (b) {
                return "<tr><td>" + esc(b.id) + "</td><td>" + b.room_number + "</td><td>" + esc(b.guest_name) +
                    "</td><td>" + esc(b.check_in) + " To " + esc(b.check_out) + "</td><td>" + money(b.total_price) +
                    "</td><td>" + esc(b.status) + "</td></tr>";
            }).join("") || '<tr><td colspan="6" class="text-center text-muted">No bookings yet</td></tr>';

            box.innerHTML = '<div class="row g-3 mb-4">' +
                stat("Rooms", rooms.length) + stat("Available now", free) +
                stat("Confirmed bookings", confirmed.length) + stat("Revenue", money(revenue)) + "</div>" +
                '<h4>Rooms</h4><div class="table-responsive mb-4"><table class="table table-sm bg-white">' +
                "<thead><tr><th>Room</th><th>Type</th><th>Price</th><th>Status</th></tr></thead><tbody>" + roomRows + "</tbody></table></div>" +
                "<h4>Bookings</h4><div class=\"table-responsive\"><table class=\"table table-sm bg-white\">" +
                "<thead><tr><th>ID</th><th>Room</th><th>Guest</th><th>Dates</th><th>Total</th><th>Status</th></tr></thead><tbody>" +
                bookingRows + "</tbody></table></div>";
        } catch (e) {
            box.innerHTML = alertBox("danger", e.message);
        }
    }

    // ---------- restore page on load / refresh ----------
    // Must stay last so every function above is already defined.
    showPage(
        location.hash.replace("#", "") ||
        localStorage.getItem("currentPage") ||
        "Home",
        false
    );

    // ---------- remember scroll position inside the section ----------
    const scrollKey = function () {
        return "scrollY_" + (localStorage.getItem("currentPage") || "Home");
    };

    window.addEventListener("scroll", function () {
        sessionStorage.setItem(scrollKey(), window.scrollY);
    });

    // Wait briefly so Rooms / Admin data finishes loading before scrolling.
    setTimeout(function () {
        const y = sessionStorage.getItem(scrollKey());
        if (y) window.scrollTo(0, Number(y));
    }, 400);

});