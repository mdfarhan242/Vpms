

# PROJECT_CONTEXT.md

## Project Overview

VPMS is a web-based placement management system connecting college placement offices, students, and recruiting companies. The supplied schema models colleges, student and company profiles, placement opportunities, student applications, and offer-letter status. The backend exposes an Express API and serves the browser-based frontend from `public`.

This document is based on the provided `server.js`, `schema.sql`, `package.json`, frontend attachments, and supplied folder structure. Route implementations and several library files are not included, so details that cannot be confirmed are identified as such.

## 1. System Overview and Technology Stack

### Backend

- **Runtime:** Node.js, minimum version 20, as declared in `package.json`.
- **Web framework:** Express `^4.21.2`.
- **Supabase client:** `@supabase/supabase-js` `^2.49.1`.
- **Environment configuration dependency:** `dotenv` `^16.4.7`. Its use is not visible in the supplied backend entry point.
- **Email dependency:** `nodemailer` `^10.6.1`.
- **PDF/browser automation dependency:** `puppeteer` `^25.19.0`.
- **Test runner:** Node.js built-in test runner, invoked with `node --test`.

### Frontend

The supplied pages are plain HTML, CSS, and browser JavaScript. They use:

- Tailwind CSS from its CDN; no version is pinned in the supplied page.
- Inter from Google Fonts.
- Native browser APIs, including `fetch`, `FormData`, and DOM event handling.
- Shared stylesheets such as `auth.css` and `dashboard.css`, plus `dashboard-navigation.js`.

No frontend framework or client-side state-management library is evidenced in the supplied files. The shown page state is held in DOM elements and ordinary JavaScript variables.

### Database and Authentication

The schema is written for **PostgreSQL**, with Supabase-specific references to the SQL Editor and `auth.users`. The schema comments state that email addresses and passwords are managed by **Supabase Auth**, while VPMS profile data is stored in application tables.

No use of Supabase Storage, another object-storage service, or file-upload workflow is evidenced in the supplied attachments. Puppeteer and Nodemailer are listed as dependencies, and offer-letter-related modules and a template appear in the folder structure, but their implementations are not attached.

## 2. User Roles and Access Control

VPMS supports three roles: `student`, `company`, and `tpo`. `resolveUserRole` maps them to `/student-dashboard.html`, `/company-dashboard.html`, and `/college-dashboard.html`, respectively. An account with no matching profile receives HTTP 403; one matching multiple roles receives HTTP 409.

Protected API handlers call `getAuthenticatedUser`. It reads `vpms_access_token` and `vpms_refresh_token` from the request cookies. Both cookies are `httpOnly`, `SameSite=Lax`, and scoped to `/`; they are `secure` in production. The access cookie uses the Supabase session expiry, while the refresh cookie lasts 30 days.

Authentication first validates the access token with Supabase `auth.getUser`. If that fails, it attempts to refresh the session using the refresh token and resets the cookies on success. If neither token works, the backend clears both cookies and returns HTTP 401.

Login uses Supabase `signInWithPassword`, then checks profile records to determine the account role before setting the session cookies. `/api/auth/me` retrieves the authenticated user’s profile and college information. Dashboard pages use same-origin requests; student and company pages redirect to login on HTTP 401 and redirect to the returned destination when the role does not match the page.

Route handlers also check for the expected role-specific profile: student routes require a student profile, company routes require a company profile, and the TPO dashboard looks up a college by `tpo_user_id`. These checks return HTTP 403 if the authenticated user lacks the corresponding profile.

### Authentication behavior visible in the attachments

- The login page sends a JSON `POST` to `/api/auth/login`. On success, it navigates to the `redirectTo` value returned by the backend.
- Dashboard requests use same-origin browser requests. Student and company dashboard API helpers explicitly set `credentials: 'same-origin'`.
- Student and company dashboards redirect to `login.html` when an API request returns HTTP 401.
- The company and student dashboards call `/api/auth/me`, inspect the returned `role`, and redirect to the returned `redirectTo` when the role does not match the page.
- The college dashboard redirects to `login.html` when its dashboard request returns HTTP 401.
- Dashboard pages provide a logout action that sends `POST /api/auth/logout`; on success, the browser returns to `login.html`.

The schema confirms that profile records reference Supabase Auth users through UUID columns. However, the supplied files do **not** show whether the backend verifies JWTs directly, uses Supabase session tokens, or implements a cookie-backed session. The folder structure includes `session.js`, `require-auth.js`, and `user-role.js`, but their source is not attached. Consequently, the exact token/session verification and server-side role-authorization process cannot be confirmed here.

## 3. Database Schema and Entities

The supplied `schema.sql` defines five application tables. `bigserial` identifiers are primary keys; Supabase Auth user IDs are UUIDs.

### `colleges`

Represents a college and its TPO account.

- `id`: `bigserial` primary key.
- `tpo_user_id`: required, unique UUID referencing `auth.users(id)`; deletes cascade.
- `college_code`: required and unique; constrained to uppercase letters, digits, underscores, or hyphens, with a length of 2–20 characters.
- `name`, `tpo_name`, `principal_name`, `contact_number`, `website`: required text fields.
- `created_at`: timestamp with time zone, defaulting to `now()`.

### `student_profiles`

Stores student-specific profile and academic data.

- `id`: `bigserial` primary key.
- `auth_user_id`: required and unique UUID referencing `auth.users(id)`; deletes cascade.
- `college_id`: required foreign key to `colleges(id)`; college deletion is restricted.
- `name`, `usn`: required text fields.
- `last_semester_cgpa`: numeric, constrained to 0–10.
- `tenth_percentage`: numeric, constrained to 0–100.
- `previous_qualification`: restricted to `12th` or `diploma`.
- `previous_score_type`: restricted to `percentage` or `cgpa`.
- `previous_score`: non-negative numeric, with an additional constraint limiting it to 10 for CGPA or 100 for percentage.
- `created_at`: timestamp with time zone, defaulting to `now()`.
- A unique index enforces uniqueness of `upper(usn)` within each college.

### `company_profiles`

Stores a recruiting company’s profile and college association.

- `id`: `bigserial` primary key.
- `auth_user_id`: required and unique UUID referencing `auth.users(id)`; deletes cascade.
- `college_id`: required foreign key to `colleges(id)`; college deletion is restricted.
- `name`, `hr_name`, `website`, `contact_number`: required text fields.
- `created_at`: timestamp with time zone, defaulting to `now()`.
- An index supports lookup by `college_id`.

### `applications`

Despite its name, the schema comment describes this table as storing company-created placement opportunities.

- `id`: `bigserial` primary key.
- `company_id`: required foreign key to `company_profiles(id)`; company deletion cascades.
- `position_name`, `description`, `location`: required text fields.
- `eligibility_year`: restricted to `all_years`, `final_year`, and `year_1` through `year_4`.
- `number_of_positions`: required positive integer.
- `required_skills`, `compensation`: optional text fields.
- `employment_type`: restricted to `full_time`, `internship`, or `contract`.
- `application_deadline`: required date.
- `status`: `active` or `closed`, defaulting to `active`.
- `created_at`: timestamp with time zone, defaulting to `now()`.
- Indexes support queries by company and creation time, and by status.

### `placement_applications`

Joins students to placement opportunities and records application progress.

- `id`: `bigserial` primary key.
- `opportunity_id`: required foreign key to `applications(id)`; opportunity deletion cascades.
- `student_id`: required foreign key to `student_profiles(id)`; student deletion cascades.
- `status`: `applied`, `shortlisted`, `selected`, or `rejected`, defaulting to `applied`.
- `offer_letter_status`: `not_sent`, `sending`, `sent`, or `failed`, defaulting to `not_sent`.
- `offer_letter_sent_at`: optional timestamp with time zone.
- `created_at`, `updated_at`: timestamps with time zone; both default to `now()`.
- A unique constraint prevents the same student from applying to the same opportunity more than once.

### Relationships and row-level security

- One college can be associated with multiple student profiles and company profiles.
- A company profile can own multiple placement opportunities.
- Students and opportunities are connected through `placement_applications`.
- All five application tables have row-level security enabled. The supplied schema does not include RLS policies, so the resulting policy behavior cannot be determined from the attachments alone.

## 4. REST API Architecture

Express mounts routers at `/api/auth`, `/api/colleges`, `/api/companies`, `/api/students`, and `/api/tpos`. JSON and URL-encoded request bodies are limited to 16 KB. Unmatched `/api` requests receive a JSON 404. The server serves static files from `public/`; its port is `PORT` or 3000 by default.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Health check. |
| `POST` | `/api/auth/login` | Authenticate with Supabase and set session cookies. |
| `POST` | `/api/auth/logout` | Clear session cookies; responds 204. |
| `GET` | `/api/auth/me` | Return role, dashboard destination, college, and account data. |
| `GET` | `/api/colleges` | Return colleges ordered by name for signup forms. |
| `POST` | `/api/students/signup` | Validate student details, create the Auth account and profile. |
| `GET` | `/api/students/opportunities` | Return active, unexpired opportunities from the student’s college, with application status. |
| `GET` | `/api/students/applications` | Return the authenticated student’s applications with opportunity and company details. |
| `POST` | `/api/students/opportunities/:id/apply` | Apply if the opportunity is active, unexpired, and belongs to the student’s college; duplicate applications return 409. |
| `POST` | `/api/companies/signup` | Validate company details, create the Auth account and profile. |
| `GET` | `/api/companies/opportunities` | Return the authenticated company’s opportunities and total applications received. |
| `POST` | `/api/companies/opportunities` | Validate and create a placement opportunity. |
| `GET` | `/api/companies/opportunities/:id/applicants` | Return applicants with student profile and email details. |
| `PATCH` | `/api/companies/opportunities/:id/applicants/:applicationId/status` | Update applicant status; selecting an applicant triggers offer-letter sending. |
| `POST` | `/api/companies/opportunities/:id/applicants/:applicationId/offer-letter` | Send an offer letter to a selected applicant. |
| `PATCH` | `/api/companies/opportunities/:id/status` | Change an owned opportunity to `active` or `closed`. |
| `GET` | `/api/companies/candidate-activity` | Return selected and rejected candidates across the company’s opportunities. |
| `POST` | `/api/tpos/signup` | Validate college and TPO details, create the Auth account and college profile. |
| `GET` | `/api/tpos/dashboard` | Return college account data, student/company lists and counts, drives, and placement reports. |

Signup and protected routes use `asyncHandler`; the global error handler maps Supabase unique-constraint errors (`23505`) to HTTP 409 and returns JSON error responses. Signup and role-specific routes use shared validation and profile-creation helpers. The supplied route code uses `adminSupabase` for database queries; its configuration is not included in the attachments.

### Visible business workflows

- The student dashboard loads applications and opportunities, displays application status, and submits applications.
- The company dashboard creates and manages opportunities, loads applicants, updates candidate status, and can request an offer letter for a selected candidate.
- The college dashboard loads student registrations, company connections, placement activity, and summary/report metrics.
- The login page prevents the browser’s default submission, checks form validity, posts JSON, and displays an error message if the request fails.

The route handlers’ precise validation, authorization, database queries, and response schemas are not present in the supplied attachments.

## 5. Frontend Module Breakdown

The supplied folder structure identifies the following pages and scripts:

- `index.html`: main entry page; detailed contents were not supplied.
- `login.html`: login form, theme toggle, password visibility toggle, submission loading state, and inline feedback.
- `student-signup.html`: student registration page; detailed form behavior is not available in the attachments.
- `company-signup.html`: company registration page; detailed form behavior is not available in the attachments.
- `tpo-signup.html`: TPO registration page; detailed form behavior is not available in the attachments.
- `student-dashboard.html`: student applications, opportunities, profile information, and application actions.
- `company-dashboard.html`: opportunity management, applicant status updates, candidate activity, account details, and offer-letter action.
- `college-dashboard.html`: college-level student, company, placement-drive, account, and reporting views.
- `dashboard-navigation.js`: shared dashboard navigation script, listed in the folder structure but not attached.
- `auth.css` and `dashboard.css`: shared stylesheets, listed in the folder structure but not attached.

The attached dashboards use DOM updates and local variables for state. Their JavaScript loads data with `fetch`, displays loading and error states, and builds some result lists dynamically. No client-side router or centralized state library is visible in the supplied code.
Signup pages load registered colleges from `/api/colleges`. Student and company signup collect a college selection; the TPO signup form creates the college record. The forms submit JSON, show loading and error/success feedback, and clear password fields after successful signup. Student signup updates the previous-score maximum and hint based on whether the score type is CGPA or percentage.

Dashboard pages keep state in DOM elements and page-level JavaScript variables. The student dashboard loads applications and eligible-to-view opportunities, and lets students apply. The company dashboard manages opportunities, applicant statuses, and offer letters. The college dashboard displays student and company data, placement drives, and report metrics. `dashboard-navigation.js` synchronizes sidebar state with URL hashes and visible sections using `IntersectionObserver`.

## 6. Key Engineering Features

### Validation

Shared server validation trims required text, limits lengths, normalizes email addresses to lowercase, validates email format, checks password confirmation and length (8–128 characters), accepts only HTTP/HTTPS website URLs, validates contact numbers, positive integers, and scores with up to two decimal places. Placement validation checks eligibility, employment type, status, candidate status, required and optional fields, and rejects invalid or past application deadlines.

The student signup route validates academic score ranges and qualification/score-type values. USNs are uppercased; the database enforces uniqueness per college. Company and TPO signup validate their required fields and verify selected/created college data.

### Placement and application rules

Students can apply only to active, unexpired opportunities belonging to their college. Duplicate applications are rejected. Company actions are scoped to opportunities owned by that company. Selected applicants cannot be moved to another status. Opportunity status is limited to `active` or `closed`.

### Offer letters and email

When a company changes an applicant’s status to `selected`, the route attempts to send an offer letter. Companies can also request sending again through the offer-letter endpoint. The implementation uses Nodemailer with SMTP settings from environment variables and attaches a generated PDF. It tracks `not_sent`, `sending`, `sent`, or `failed`, guards against duplicate concurrent sends, and records the sent timestamp on success.

Puppeteer renders an A4 PDF from `backend/templates/offer-letter.html`. Template values are HTML-escaped before substitution. SMTP configuration and connection errors are converted into user-facing messages; other failures are logged with an error code or name.

### Database integrity and testing

PostgreSQL constraints enforce foreign keys, uniqueness, allowed values, and numeric ranges. Row-level security is enabled on all five application tables; policies were not included in the supplied schema. The folder structure lists tests for offer-letter email/PDF, placement validation, user roles, and validation; test source and results were not provided.