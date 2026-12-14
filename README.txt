https://gymnastt.github.io/Secret_santa2026/ 
COZY COQUETTE SECRET SANTA - LOCAL PROTOTYPE

Open index.html in a browser, or use VS Code Live Server.
Add any number of participants. Create and browse wish lists.
Record assignments drawn elsewhere first, then click random draw for the remaining participants.
The draw uses randomized backtracking to ensure no self-draws or duplicate recipients.
Emergency demo: create a PIN of at least four characters and click names to reveal assignments.

IMPORTANT: This is NOT a multi-user or secure website. All information is stored in the browser's localStorage on one device. Anyone with access to the browser's developer tools can read assignments and PIN. Do not use real secrets here.

NEXT BUILD PHASE:
- Firebase Authentication with persistent accounts and organizer role.
- Firestore with server-side rules to protect private assignments and allow public wish lists.
- Cloud Functions or trusted server transaction for collision-free draws and existing assignment validation.
- Year-based exchange records, preserved history, and randomized non-repeat matching.
- Organizer-only emergency access, using server-enforced authentication (not a client-side PIN).
- Hosting so everyone can use it from their own phones.

NEW ACCOUNT REQUESTS (DEMO): People may request a new account for a future year. Organizer can approve/reject requests from the Emergency section. Approval adds the name to the local participant list; it does not create a real authenticated account or a year-specific membership. This demonstration does NOT synchronize requests across phones. In production, enforce organizer approval with server-side roles and per-year membership, and disable the direct Add person path for non-organizers.
