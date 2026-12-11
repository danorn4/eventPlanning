# Utah Event Hub — Final Project Report

## Project Summary
**Utah Event Hub** is a full-stack event services marketplace that helps people find, compare, and book local Utah vendors like venues, DJs, photographers, caterers, and photo booths. Users can search vendors on an interactive map by distance and travel radius, save favorites to Pinterest-style boards, plan events with live budget tracking, and ask a built-in AI assistant about pricing and open dates. Vendors also have their own portal to manage their business profile, services, and availability calendar.

---

## Diagrams
The following diagrams were generated with Google Gemini, but follow the structure that I created for this application:

### Database Schema
![Database Schema](./demo/db_schema.jpeg)

### Architecture
![Architecture](./demo/architecture.jpeg)

### AI Flow
![AI Flow](./demo/ai_flow.jpeg)

---

## Demo
<video controls src="demo/demo.mov" title="Title"></video>

---

## What I Learned
- **How a full-stack app connects together:** I learned how the browser (in my case React), the API messenger (`client.js`), the backend (`api.py` with FastAPI), and the database (PostgreSQL through Supabase) each have their own jobs but are connected, protecting sensitive data such as secrets, database passwords, and API keys.
- **Keeping AI safe around a real database:** Letting an AI write my SQL queries is powerful, but risky. I learned how to protect my database by never giving AI my keys and also setting up read-only connections and row-level security.
- **Integrating open-source tools:** I learned how to integrate Leaflet (an open-source map) in order to make an interactive map that used geo-coordinates to help query my database based on location for searches and servicing clients.

---

## How This Project Integrates with AI
The app includes a built-in **AI Event Assistant**. When a user asks a plain English-like question — *"Which florists are free on December 18, 2026?"* or *"What's the cheapest way to cater and have a photo booth for 100 guests in an event in Provo?"* — the backend sends the question and our database table structure to the OpenAI API. OpenAI generates a SQL query, the backend runs it against a **read-only PostgreSQL connection**, and the AI turns the database results into a clear, readable answer.

Eventually, I'd like a feature where AI suggests businesses based on themes, vibes, or colors, and creates boards for the end-user.

---

## How I Used AI to Build This Project
I used AI as a coding partner to build something much bigger than I could have finished alone in 30–40 hours. Specifically, I leaned heavily on AI to generate and iterate on the **React/JSX frontend pages and UI components**. That freed me up to focus on understanding and building the core plumbing—the PostgreSQL database, the FastAPI backend (`api.py`), the API client (`client.js`), authentication, geocoding, and the marketplace business logic. I also used AI to help debug issues like map rendering errors, geocoding failures, and SQL distance queries.

---

## Why This Project Is Interesting to Me
I used to own a photo booth business and have been involved with the event industry for some years now. I always had to advertise through multiple platforms. And, although that is good practice, I believe it can be tedious for clients to have to contact vendors and services through different mediums. I think streamlining this, like Airbnb or travel websites, could be a successful business, especially in Utah.

---

## System Design Details
- **Authentication:** Login and signup are handled by **Supabase Auth**. When a user logs in, the browser gets a token that `client.js` automatically sends to `api.py` on every request. The backend verifies that token with Supabase to know whether the user is a guest, a client, or a vendor before letting them view or edit private data.
- **Scaling:** Right now the database and auth already run in the cloud on Supabase, while the frontend and backend run locally. To scale for real public traffic, the React/Vite frontend would be hosted as static files on Vercel or Netlify, and the FastAPI backend on Render or Railway. As traffic grows, adding **Redis** would be the next step to cache repeated city/ZIP lookups (avoiding OpenStreetMap rate limits) and rate-limit AI chat requests.
- **Failover Strategy:** The backend separates reads and writes into two database pools (`DATABASE_URL_READONLY` and `DATABASE_URL_APP`) so an AI error can never corrupt data. External calls (like OpenStreetMap geocoding and OpenAI) are wrapped with timeouts and error handling—so if the AI or geocoding service goes down, the app returns a clean message instead of crashing, and core browsing and booking still work.