# Device accounts and deployment

## Create a device account

1. Sign in as an administrator and open **Settings ? Create device account**.
2. Enter the username, a password of at least 12 characters and the exact MQTT device ID, for example `prototype2`.
3. For a new device, enter the exact published channel IDs separated by commas, in display order. For an existing device, leave the channel field blank.
4. Share the credentials privately. The viewer sees the assigned device only. The MQTT worker uses the configured broker and topic for every device and loads new mappings as it refreshes its configuration.

Existing enabled accounts keep their passwords and access. Accounts left disabled by the former signup flow stay disabled.

## Prepare a Vercel preview

Give the preview a separate PostgreSQL database and broker feed for testing. Apply migrations using `npm run db:migrate` with that database's `DATABASE_URL` before opening the preview. The existing Vercel production build applies migrations automatically. The preview build skips them. Both the Vercel and VPS web builds use the frontend's own origin for API requests. Mail credentials and OTP environment variables are no longer required.

## Prepare a VPS release

Point `/etc/minsakthi/web.env` at the intended PostgreSQL database. Set `NODE_ENV=production`, `PORT=3001`, and set `PUBLIC_API_ORIGIN` and `ALLOWED_ORIGINS` to the public HTTPS origin. Configure the reverse proxy to forward that host and scheme to the app at `127.0.0.1:3001`. Open the app using that HTTPS address, which allows the browser to retain the secure refresh cookie.

After building both images and confirming the database, apply the schema:

```bash
sudo docker run --rm --env-file /etc/minsakthi/web.env minsakthi-mqtt npm run db:migrate
```

Migration adds the device assignment column. To carry over users and readings to a different database, restore their data separately before switching the app to it.

## Create or recover the administrator

An existing administrator can use their current password and login name, including an existing email address. For a new database, or if you lost the password, run the following in Bash on the VPS. Only a server operator with database access can run this command. Set `ADMIN_USERNAME` to the username you want, or to the existing administrator's login name to reset it.

```bash
read -r -s -p 'Administrator password (12?128 characters): ' admin_password
printf '\n'
printf '%s\n' "$admin_password" |
  sudo docker run --rm -i --env-file /etc/minsakthi/web.env \
    -e ADMIN_USERNAME=admin \
    minsakthi-mqtt node packages/db/dist/admin.js
unset admin_password
```

On a database with multiple sites, add `-e ADMIN_SITE_ID=YOUR_SITE_UUID` before the image name. For an empty database, add `-e ADMIN_SITE_NAME=Min-Sakthi` to create its first site. Resetting a password revokes existing sessions for that administrator. No test password is used. For a Vercel preview, run the same script with its database URL in your private environment from an authorized terminal after building the server.

With the app running, check `/health/ready`, sign in, and reload the page to check session restoration. Create a viewer in Settings and open a private browser window. Confirm it can sign in, has only its device, and receives new readings when that device publishes.
