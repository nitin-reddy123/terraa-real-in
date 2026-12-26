# Terraa Real.in — Full-Stack Real Estate Website

A clean, minimal real estate website for **Terraa Real.in, Hyderabad**.

Tagline from the logo: **Buy | Sell | Invest**. The website also includes **Rent**, as requested.

> **Important:** The properties shown at first are **sample/demo listings**. They are only for learning and testing. Replace them with real properties from the Admin page before using the website for business.

## What the website can do

- Search properties by keyword or area
- Filter by Buy, Rent or Invest
- Filter by area, property type, bedrooms and budget
- Open a property details page
- Create an account and log in
- Save favourite properties
- Send a contact or Sell enquiry
- Admin login
- Admin can add, edit and delete properties
- Admin can read contact and Sell enquiries

No external or paid API key is needed for this first version.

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

- `GET /api/properties` — get properties
- `POST /api/auth/register` — create an account
- `POST /api/auth/login` — log in
- `POST /api/favourites/:propertyId` — save a favourite
- `POST /api/enquiries` — save a contact/Sell message
- `POST /api/properties` — admin adds a property

### 3. Database — where information is stored

The database is **SQLite**. It is one file created automatically:

```text
backend/terraa.db
```

It stores:

- users
- properties
- favourites
- enquiries

The database file is not uploaded to GitHub because `.gitignore` ignores `*.db` files.

### 4. API — how frontend and backend talk

An **API** is a set of URLs the frontend uses to ask the backend for work.

Example flow when searching:

1. User selects **Buy** and types **Kokapet**.
2. React sends a request to `/api/properties?purpose=buy&q=Kokapet`.
3. Express receives the request.
4. Express asks SQLite for matching properties.
5. Express sends the properties back as JSON.
6. React shows clean property cards.

### 5. Login security

- Passwords are **hashed with bcrypt** before saving. The real password is not stored.
- After login, the backend gives the browser a **JWT token**.
- The frontend sends that token with protected requests.
- Normal users can save favourites.
- Only users with the `admin` role can add/edit/delete properties and read enquiries.

---

## Folder structure

```text
tierraa-real-estate/
├── frontend/                 React website
│   ├── public/
│   │   └── terraa-real-logo.jpg
│   ├── src/
│   │   ├── components/       Logo, navigation, property card
│   │   ├── pages/            Home, Properties, Login, Admin, etc.
│   │   ├── api.js            Talks to backend API
│   │   ├── AuthContext.jsx   Login state
│   │   └── styles.css        Minimal design and colours
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── backend/                  Node.js + Express API
│   ├── src/
│   │   ├── routes/           Auth, properties, favourites, enquiries
│   │   ├── middleware/       Login/admin protection
│   │   ├── db.js             SQLite tables and sample data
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
- read enquiries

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

The backend builds a safe SQLite query using the selected purpose, area, type, bedrooms, budget and keyword.

### Register and login

1. User submits name, email and password.
2. Backend hashes the password with bcrypt.
3. Backend saves the user in SQLite.
4. Backend returns a JWT token.
5. Frontend stores the token in browser `localStorage`.
6. Protected requests send `Authorization: Bearer <token>`.

### Favourites

- A logged-in user clicks the heart on a property.
- Frontend calls the favourites API.
- Backend saves the user ID + property ID in SQLite.
- The Favourites page loads only that user's saved properties.

### Contact and Sell enquiries

- Contact form: `/contact`
- Sell form: `/sell`
- Property enquiry: open a property and click **Enquire about this home**

The message is saved in the `enquiries` table. It does not send an email yet. The admin reads messages on the Admin page.

### Admin

Admin routes are protected in two steps:

1. User must be logged in.
2. User role must be `admin`.

So even if a normal user opens `/admin`, they cannot add/delete properties or read enquiries through the API.

---

## Private settings and API keys

This version needs **no external API key**.

Private settings are listed in `.env.example`:

```env
PORT=4000
JWT_SECRET=change-this-to-a-long-random-secret
ADMIN_EMAIL=admin@terraa.local
ADMIN_PASSWORD=change-this-password
DATABASE_PATH=./terraa.db
```

Copy it to `backend/.env` only when you want to change values.

Later optional services may need keys:

- Google Maps — map/location features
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
- Add environment variables: `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
- The host provides `PORT` automatically.

### Database warning

SQLite is good for local learning. Many free backend hosts use temporary storage, so a SQLite file can be lost when the service restarts or redeploys.

Before real public use, move the database to a cloud database such as:

- PostgreSQL on Render/Railway/Supabase
- Supabase Postgres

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
- Property images are added by URL in Admin; direct image upload is not included yet.
- Contact/Sell messages are saved for Admin; email notification is not included yet.
- No Google Maps integration yet.
- No payment system.
- SQLite should be replaced with a cloud database before serious public deployment.
