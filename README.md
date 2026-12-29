# Stadium tickets
Needs Node 22.13+ (24 LTS recommended). SQLite is built in.

    npm install
    cp .env.example .env    # Windows: copy .env.example .env
    npm start               # http://localhost:3000 and /admin

1. Test with `MOCK_PAYMENTS=true`. Promo code: LION10.
2. PayHere: add your sandbox merchant ID and secret. PayHere cannot reach localhost, so run a tunnel (e.g. ngrok) and set PUBLIC_URL to its address, approved in your PayHere account.
3. Set a strong ADMIN_KEY. Delete stadium.db to reseed.

    server.js  db.js  package.json  .env.example
    public/    index.html (3D viewer)  app.js (marketplace)  admin.html
