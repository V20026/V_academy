# Migration notes from supplied files

- `vacadem.js`: its endpoint/action model was used as the functional reference, but it was not copied as runnable code. The new API uses explicit REST routes, token sessions, role middleware, validation, bounded request bodies, rate limiting and atomic persistence.
- `package.json`: replaced with the backend v2 dependency/script manifest.
- `index.html`: the supplied API-test interface was replaced by `tester.html` for the v2 endpoints.
- `admus.json`: deliberately not imported. The supplied file had a plaintext credential (`admin` / `123`). V2 bootstraps an admin from environment variables only when no admin exists.
- `marked.umd.min.js`: not used in the test interface. The test interface displays API responses as text and does not execute or render lesson Markdown. Production clients should use a Markdown renderer plus HTML sanitizer.
