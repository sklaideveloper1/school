# School Manager

Two programs that share one database:

| File | Who uses it |
|---|---|
| `index.html` | School: Principal / Office, Teacher, Parent |
| `admin.html` | You (developer): schools, license, features, payments |

## A. Try it offline
1. Unzip the folder.
2. Open `admin.html` (Chrome or Edge). Create your developer account.
3. Go to **Schools** and press **Make a sample school** (or **Add school**). Note the password shown.
4. Open `index.html` and log in with the school code, username and password.

Offline data stays in **one browser on one computer**. Clearing browser data deletes it, so download a backup (admin > Backup) often. Offline mode is for testing: a person who knows computers can change offline data, including the license date.

## B. Make the Google database
1. Create a new Google Sheet, for example "School Manager DB". **Do not share it with anyone.**
2. In the Sheet open **Extensions > Apps Script**.
3. Replace everything in `Code.gs` with the code from the one script file, `Code.gs` (from the script zip).
4. Choose the function **setup** and press **Run**. Allow access. Open the log and copy the **setup key**.
5. **Deploy > New deployment > Web app.** Execute as: **Me**. Who has access: **Anyone**.
6. Copy the web app URL (it ends with `/exec`).
7. In `js/config.js` set `API_URL: 'your URL here'`.
8. Open `admin.html` and create the developer account with the setup key.
9. To move your offline data: first download a backup while still offline, then **Restore** it online.

After any change in the script use **Deploy > Manage deployments > Edit > New version**.

## C. Host on GitHub
1. Create a repository and upload `index.html`, `admin.html`, `css/`, `js/` and `README.md`.
2. **Settings > Pages > Deploy from a branch > main > / (root)**.
3. School address: `https://YOURNAME.github.io/REPO/` and yours ends with `/admin.html`.

Never upload a backup file or any password. The `API_URL` is visible to visitors; that is normal, because the server checks every login and permission. Use a long developer password.

## Limits
- Google Sheets suits small schools (a few hundred students). The server handles one request at a time and slows down as data grows.
- If you sell to many schools or large ones, move to a real database.
- It stores children's details: give logins only to the right people.
- No online fee payment, SMS or WhatsApp yet.

## Logins
- Parent: the office creates it under **Teachers and logins** with the child's admission number.
- Teacher: give classes like `6-A, 7-B`.
- 5 wrong passwords lock a login for 5 minutes.
- Forgot principal password: admin > Schools > **Passwords**.

## Email OTP for the developer (online only)
Admin > **Email OTP** > Switch on. Login then needs the password and a 6-digit code from your email.
If you lose that email, delete the developer row in the **users** sheet and create the account again with the setup key.
