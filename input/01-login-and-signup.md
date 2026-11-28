# 1. Login and Signup System

Create a secure authentication system with the following features:

- Customer registration and signup.
- Login using username or email and password.
- Forgot password functionality.
- Password reset through OTP verification using Brevo (to be integrated later).
- Password visibility toggle.
- Form validation and error messages.
- Secure password storage.
- User logout functionality.
- Role-based authentication.

## Single login page

Use **one login page** for both customers and administrators. After successful login, automatically redirect users based on their assigned roles:

| Role     | Redirect to        |
| -------- | ------------------ |
| Customer | Customer Dashboard |
| Admin    | Admin Dashboard    |
