# Terraa Real.in — Full-Stack Real Estate Website

A clean, minimal real estate website for **Terraa Real.in**.

Tagline from the logo: **Buy | Sell | Invest**.

> **Important:** The properties shown at first are **sample/demo listings**. They are only for learning and testing. Replace them with real properties from the Admin page before using the website for business.

## What the website can do

- Search by location, village, mandal, district, venture or keyword
- Filter by Buy, Sell or Invest purpose (the Sell enquiry page also remains for owners)
- Filter by category: Open Plots, Agricultural Lands, Commercial or Residential
- Filter by village, mandal, district, venture, road facing, square yards, type, bedrooms and public-price budget
- Open a property details page with a site-image gallery, plot/location details and road access
- Click a property location (card or detail page) to open it in Google Maps
- Paste Google Drive image share links in Admin; they are converted for display (share as “Anyone with the link”)
- Create an account and log in
- Customer Panel with profile, favourites, my enquiries and site-visit requests
- Save favourite properties
- Send a contact or Sell enquiry; logged-in enquiries appear in the Customer Panel
- Request a site visit from a property page or the Customer Panel
- Floating Terraa Assistant chatbot for common questions and property searches
- Admin login
- Admin can add, edit and delete properties in one combined form
- Admin can manage enquiry and site-visit statuses

No external or paid API key is needed for this first version.

## Property categories and combined form

Admin uses **one combined property form**, not separate pages. Its sections are:

1. **Basic** — title, Buy/Sell/Invest purpose, public price, bedrooms, bathrooms, built-up size and featured flag.
2. **Category & Plot Details** — Open Plots, Agricultural Lands, Commercial or Residential; type; plot size; total square yards; road facing; road size; venture name.
3. **Location** — location name, area/locality, village, mandal, district, state and city.
4. **Road Access** — distance/access notes for National Highway, Service Road, Outer Ring Road and Regional Ring Road (for example `2 km`, `500 m` or `Adjacent`).
5. **Rates (Admin only)** — owner rate per square yard and final negotiable rate per square yard. Admin also sees calculated totals from total square yards. The public price is not overwritten automatically.
6. **Images & Description** — multiple site-image URLs, one per line, with a live preview, and the site description. Google Drive share links (`drive.google.com/file/d/.../view`, `open?id=...`, `uc?id=...`) are automatically converted to displayable image URLs; the Drive file must be shared as “Anyone with the link”. The first working image is used on cards; all working images appear in the detail gallery.

> **Admin-only rates:** `owner_rate_per_sq_yard` and
> `final_negotiable_rate_per_sq_yard` are removed from public property
> list/detail and favourites API responses. They are returned only by
> protected admin endpoints and admin create/update responses.

---

## Simple explanation: how it works

Think of the website as three parts working together.

### 1. Frontend — what the user sees

The frontend is in the `frontend` folder.

- **React** builds the pages and buttons.
- **Vite** runs the frontend during development and builds it for deployment.
- **JavaScript** controls clicks, forms and page changes.
- **CSS** controls colours, spacing and the minimal design.

Examples: homepage, property cards, login form, admin form.

### 2. Backend — the worker behind the website

The backend is in the `backend` folder.

- **Node.js** runs JavaScript on the server.
- **Express** creates the API routes.

Examples:

- `GET /api/properties` — get public properties (admin-only rates removed)
- `GET /api/properties/admin` — admin-only property list including owner/final rates
- `POST /api/auth/register` — create an account
- `POST /api/auth/login` — log in
- `POST /api/favourites/:propertyId` — save a favourite
- `PUT /api/auth/profile` — customer updates name/phone (email is read-only)
- `POST /api/auth/change-password` — change password after checking the current one
- `POST /api/enquiries` — save a contact/Sell message; a logged-in customer is attached from the token
- `GET /api/enquiries/mine` — only the logged-in customer's enquiries
- `PATCH /api/enquiries/:id/status` — Admin sets `new`, `contacted` or `closed`
- `POST /api/site-visits` — customer requests a site visit
- `GET /api/site-visits/mine` — only the logged-in customer's site visits
- `PATCH /api/site-visits/:id/cancel` — customer cancels a pending/confirmed visit
- `GET /api/site-visits` and `PATCH /api/site-visits/:id/status` — Admin list/status
- `POST /api/properties` — admin adds a property

### 3. Database — where information is stored

The database has two modes:

- **Production (Neon PostgreSQL):** when the `DATABASE_URL` environment
  variable is set, all data is stored in PostgreSQL on Neon. Properties
  added in Admin, users, enquiries and site visits stay saved even when
  Render restarts or redeploys.
- **Local development (SQLite):** when `DATABASE_URL` is not set, a local
  SQLite file is created automatically at `backend/terraa.db`, so the site
  runs on a laptop with no cloud account.

It stores:

- users (including customer phone)
- properties
- favourites
- enquiries (including optional customer ownership and status)
- site_visits

The local database file is not uploaded to GitHub because `.gitignore` ignores `*.db` files. The Neon `DATABASE_URL` is a secret and must only live in Render's environment settings (or a local `backend/.env`), never in GitHub.

### Existing database migration

On startup, the backend creates any missing tables and adds any missing
property category/plot/location/road-access/rate/multi-image columns, the
customer `users.phone` column, and enquiry `user_id`/`status` columns with
`ALTER TABLE ... ADD COLUMN`. It also creates the `site_visits` table and
indexes if missing. Existing users, properties, favourites and enquiries are
preserved. Category and location defaults are backfilled from the old
type/area where possible, and an old single `image_url` is copied into the
multi-image list. Old anonymous enquiries remain anonymous and Admin-visible;
their status defaults to `new`.

Property purposes are `buy`, `sell` and `invest`. On startup, an existing
Neon/PostgreSQL database has only its old purpose CHECK constraint replaced
with the Buy/Sell/Invest constraint, and an existing SQLite database is
rebuilt in place if its table CHECK predates Sell; rows and related
favourites/enquiries/site visits are preserved. Rent remains removed: for an
old database, the four exact monthly-priced demo listings from the first seed
are removed so a monthly amount is not shown as a sale price. Any other
legacy rent row is preserved, converted to Buy and unfeatured; Admin should
review its public price before featuring it.

### 4. API — how frontend and backend talk

An **API** is a set of URLs the frontend uses to ask the backend for work.

Example flow when searching:

1. User selects **Buy** and types **Kokapet**.
2. React sends a request to `/api/properties?purpose=buy&q=Kokapet`.
3. Express receives the request.
4. Express asks the database (Neon PostgreSQL in production, SQLite locally) for matching properties.
5. Express sends the properties back as JSON.
6. React shows clean property cards.

### 5. Login security

- Passwords are **hashed with bcrypt** before saving. The real password is not stored.
- After login, the backend gives the browser a **JWT token**.
- The frontend sends that token with protected requests.
- Normal customers can use the Customer Panel, save favourites, see only
  their own enquiries/site visits, and cancel their own pending/confirmed visits.
- Customer ownership always comes from the verified login token, never from a
  `user_id` sent by the browser.
- Only users with the `admin` role can add/edit/delete properties, read all
  enquiries/site visits, and update their statuses.

---

## Folder structure

```text
tierraa-real-estate/
├── frontend/                 React website
│   ├── public/
│   │   └── terraa-real-logo.jpg
│   ├── src/
│   │   ├── components/       Logo, navigation, cards, chatbot, site-visit form
│   │   ├── pages/            Home, Properties, Customer Panel, Admin, etc.
│   │   ├── api.js            Talks to backend API
│   │   ├── chatbot.js        Rule-based assistant/search parsing
│   │   ├── AuthContext.jsx   Login state
│   │   └── styles.css        Minimal design and colours
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── backend/                  Node.js + Express API
│   ├── src/
│   │   ├── routes/           Auth, properties, favourites, enquiries, site visits
│   │   ├── middleware/       Login/admin protection
│   │   ├── db.js             Neon PostgreSQL / SQLite tables, migrations and sample data
│   │   ├── propertySerializer.js  Public/admin property response rules
│   │   └── server.js         Starts the backend
│   └── package.json
├── .env.example              Example private settings
├── .gitignore                Files GitHub should not upload
├── package.json              Shortcuts to run both parts
└── README.md                 This guide
```

---

## Run it on a Windows laptop

### Step 1: Install Node.js

Install **Node.js 22.5 or newer** from:

https://nodejs.org/

Then open **PowerShell** and check:

```powershell
node -v
npm -v
```

Both commands should show version numbers.

### Step 2: Open the project folder

If the project is in Downloads, for example:

```powershell
cd $HOME\Downloads\tierraa-real-estate
```

Change the path if you saved it somewhere else.

### Step 3: Install packages

Run this once:

```powershell
npm run install:all
```

This installs packages for the root project, frontend and backend.

### Step 4: Start frontend and backend together

```powershell
npm run dev
```

Then open:

```text
http://localhost:5173
```

The backend API runs at:

```text
http://localhost:4000/api/health
```

Keep PowerShell open while using the website. Press `Ctrl + C` to stop.

### Optional: run only the backend

```powershell
npm --prefix backend run dev
```

### Optional: run only the frontend

```powershell
npm --prefix frontend run dev
```

### Build the frontend for production

```powershell
npm run build
```

This creates `frontend/dist`. After building, this command starts the backend and also serves the built frontend:

```powershell
npm start
```

Then open `http://localhost:4000`.

---

## Demo admin login

For local testing only:

```text
Email:    admin@terraa.local
Password: TerraaAdmin123!
```

Log in, then open **Admin**.

From Admin you can:

- add a property
- edit a property
- delete a property
- read all enquiries and set each status to New, Contacted or Closed
- read site-visit requests and set Pending, Confirmed, Completed or Cancelled

### Change the admin password before real use

The demo password is only for local learning. Before putting the website online:

1. Copy `.env.example` to `backend/.env`.
2. Change `ADMIN_PASSWORD` to a strong private password.
3. Change `JWT_SECRET` to a long random private value.
4. Delete the old local `backend/terraa.db` if the demo admin was already created, then restart the backend so the new admin is seeded.  
   **Warning:** deleting the database also deletes local users, properties, favourites and enquiries.
5. Never upload `backend/.env` to GitHub.

The `.gitignore` file already ignores `.env` and database files.

---

## How each feature works

### Search and filters

The Properties page sends the selected filters to:

```text
GET /api/properties
```

The backend builds a safe parameterized query using purpose, category, location,
village, mandal, district, venture, road facing, square yards, type,
bedrooms, public-price budget and keyword. It never filters publicly by
owner or final negotiable rates.

### Register and login

1. User submits name, email and password.
2. Backend hashes the password with bcrypt.
3. Backend saves the user in the database.
4. Backend returns a JWT token.
5. Frontend stores the token in browser `localStorage`.
6. Protected requests send `Authorization: Bearer <token>`.

### Customer Panel

Normal customer login opens `/customer-panel`. It contains:

- **Overview** — favourite, enquiry and upcoming site-visit counts
- **Profile** — edit name and phone; email is read-only; change password with
  the current password
- **Favourites** — saved public properties; remove a favourite or open details
- **My Enquiries** — only enquiries attached to that customer, with status
- **Site Visits** — request a visit and track/cancel pending or confirmed visits

The old `/favourites` link redirects to the Customer Panel favourites tab.

### Favourites

- A logged-in user clicks the heart on a property.
- Frontend calls the favourites API.
- Backend saves the user ID + property ID in the database.
- Customer Panel loads only that user's saved properties, without Admin rates.

### Contact and Sell enquiries

- Contact form: `/contact`
- Sell form: `/sell`
- Property enquiry: open a property and click **Enquire about this property**

Anonymous enquiries still work. When a customer is logged in, the backend
attaches the enquiry to that customer from the verified token; the browser
cannot choose another customer's ID. Admin sees anonymous and customer
enquiries together and can set `new`, `contacted` or `closed`. The customer
sees the updated status in My Enquiries. No email/SMS notification is sent yet.

### Site visit requests

Customers can request a visit from a property page or Customer Panel →
Site Visits. They choose property, preferred date/time, phone and optional
notes. The backend checks that the property exists, the date is valid and not
in the past, the time is valid, and a phone number is present. Statuses are
`pending`, `confirmed`, `completed` and `cancelled`. Customers can cancel
only their own pending/confirmed requests; Admin can update every request.
No email/SMS confirmation is sent yet.

### Terraa Assistant chatbot

The floating **Chat with Terraa** button is rule-based and local. It needs no
paid or external API key. It answers common Buy/Sell/Invest, category,
search/filter, favourites, enquiry, site-visit, contact and Customer Panel
versus Admin questions.

It also parses property searches from the current public API data, including
category synonyms, location/village/mandal/district/venture partial or fuzzy
matching, budgets such as `50 lakh`, `50L`, `1 crore`, `1cr` and ranges,
square-yard ranges, road facing, road size, bedrooms and road-access
follow-ups such as “near ORR”. It keeps short conversation context for
follow-ups such as “only east facing”, “under 80 lakh” and “show more”.
It states the filters understood and the exact-match count. If there is no
exact match, it says so and labels any results as closest alternatives.
It asks a clarifying question for ambiguous requests such as “land” or a
budget without lakh/crore. It only uses public property fields and never
shows owner/final negotiable rates. A paid AI API can be added later for
smarter free-form answers, but is not required now.

### Admin

Admin routes are protected in two steps:

1. User must be logged in.
2. User role must be `admin`.

So even if a normal user opens `/admin`, they cannot add/delete properties or read enquiries through the API.

The Admin page loads `GET /api/properties/admin`, which requires an admin
token and includes the admin-only rates needed for editing. Public visitors
and normal logged-in users receive serialized properties without those rate
fields, including in Favourites.

---

## Private settings and API keys

This version needs **no external API key**.

Private settings are listed in `.env.example`:

```env
PORT=4000
JWT_SECRET=change-this-to-a-long-random-secret
ADMIN_EMAIL=admin@terraa.local
ADMIN_PASSWORD=change-this-password
# DATABASE_URL=postgresql://... (Neon connection string; production only)
DATABASE_PATH=./terraa.db
```

Copy it to `backend/.env` only when you want to change values.

Later optional services may need keys:

- Google Maps API — embedded maps (clickable location search links need no key)
- Cloudinary or similar — property image uploads
- Email service — send enquiry emails

Keep those keys in `.env` or the deployment website's environment settings. Never paste real keys into GitHub code.

For a separately deployed frontend, set this frontend environment variable:

```env
VITE_API_URL=https://your-backend-url.example.com
```

Do not add a trailing slash.

---

## Put the code on GitHub

Do this after testing locally.

### Step 1: Create a GitHub repository

1. Sign in to GitHub yourself.
2. Click **New repository**.
3. Name it, for example: `terraa-real-estate`
4. Choose **Public** or **Private**.
5. Do **not** add a README, `.gitignore` or licence on GitHub, because this project already has files.
6. Click **Create repository**.

### Step 2: Push from PowerShell

Open PowerShell in the project folder and run:

```powershell
git init
git add .
git commit -m "Build Terraa Real.in full-stack website"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/terraa-real-estate.git
git push -u origin main
```

Replace `YOUR-USERNAME` with your GitHub username.

GitHub may ask you to sign in in the browser. Do that yourself. Never share your GitHub password or token in chat.

Before pushing, check that these are **not** included:

- `node_modules`
- `backend/.env`
- `backend/terraa.db`
- `frontend/dist`

The included `.gitignore` should handle them.

---

## Deployment outline for later

GitHub stores the code. Deployment makes the website public.

### Frontend: Vercel

- Import the GitHub repository into Vercel.
- Set root directory to `frontend`.
- Build command: `npm run build`
- Output directory: `dist`
- Add environment variable `VITE_API_URL` with the public backend URL.

### Backend: Render or Railway

- Create a web service from the same GitHub repository.
- Set root directory to `backend`.
- Install command: `npm install`
- Start command: `npm start`
- Add environment variables: `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`,
  and `DATABASE_URL` (see below).
- The host provides `PORT` automatically.

### Permanent database: Neon PostgreSQL (free)

Render's free filesystem is temporary, so a SQLite file there is lost when
the service restarts. Use Neon's free PostgreSQL instead:

1. Create a free project at https://neon.tech (no card needed for the
   free plan).
2. In the Neon console, open **Connect** and copy the connection string.
   It looks like
   `postgresql://user:password@ep-....aws.neon.tech/neondb?sslmode=require`.
3. In Render, open the Terraa web service → **Environment** → add a
   variable named exactly `DATABASE_URL` and paste the connection string
   as its value. Save; Render redeploys automatically.
4. On first start the backend creates all tables in Neon, seeds the sample
   properties (only because the database is empty) and creates the Admin
   account from `ADMIN_EMAIL`/`ADMIN_PASSWORD`. Later restarts reuse the
   same Neon data, so Admin-added properties stay saved and visible.
5. Check `https://your-site.onrender.com/api/health` — it reports
   `"database":"postgres"` when Neon is connected.

> **Secret rule:** `DATABASE_URL` contains the database password. Paste it
> only into Render's Environment settings (or a local `backend/.env`).
> Never commit it to GitHub and never share it in chat.

Without `DATABASE_URL` the backend falls back to the local SQLite file,
which is fine for development on a laptop.

Also change the demo admin password and JWT secret before deployment.

---

## Design notes

- Logo: `frontend/public/terraa-real-logo.jpg`
- Background: ivory/off-white
- Primary colour: deep green from the logo
- Accent: leaf green, used sparingly
- Large spacing, simple navigation, one clear homepage search
- No fake statistics or busy sections

To replace the logo later, replace `frontend/public/terraa-real-logo.jpg` with the new logo file using the same filename.

---

## Current limitations

- Sample properties and sample images are for demonstration.
- Multiple site images are added by URL in Admin (one per line, Drive share links supported when shared as “Anyone with the link”); direct image upload is not included yet.
- Contact/Sell messages and site visits are saved in the website; email/SMS notifications are not included yet.
- The chatbot is rule-based/local, so very complex free-form questions are directed to a Contact enquiry. A paid AI API can be added later.
- Locations open a Google Maps search in a new tab; there is no embedded map or exact pin/coordinate field yet.
- No payment system.
- Production data is permanent only when `DATABASE_URL` (Neon PostgreSQL) is set on the host; without it the backend uses a local SQLite file that free hosts can wipe on restart.
