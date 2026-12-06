# party

Listening-party server. Host makes a party, uploads a zip of audio (unzipped in the browser, uploaded track by track), shares the link, everyone hears the same thing in sync.

Run: `npm install && npm start` (PORT env, default 3000). Files live in the OS temp dir (override with PARTY_DIR) and are wiped on restart; parties are deleted after 12h idle. Cap per party: MAX_PARTY_MB (default 800).

## VPS
- pm2: `pm2 start server.js --name party`
- nginx (needs websocket upgrade + big uploads):
```
server {
  server_name party.fishpog.lol;
  client_max_body_size 500m;
  proxy_request_buffering off;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 3600s;
  }
}
```
- DNS: A record `party` -> VPS IP at Spaceship, then `certbot --nginx -d party.fishpog.lol`.
