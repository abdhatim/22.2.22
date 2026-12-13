// npm run serve: the app at http://localhost:8080/ (or PORT), for trying it by hand.
const { serve } = require('../lib/server');
serve(Number(process.env.PORT) || 8080).then(s => console.log(`http://localhost:${s.address().port}/`));
