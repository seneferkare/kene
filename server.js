const express = require('express');
const session = require('express-session');
const multer = require('multer');
const fs = require('fs-extra');
const path = require('path');
const app = express();

const ADMIN_PASS = "KEMET2026";
const DB_PATH = './data/members.json';
const LOG_PATH = './data/logs.json';

app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use('/uploads', express.static('public/uploads'));
app.use(express.urlencoded({ extended: true }));
app.use(session({ secret: 'kemudja-secret', resave: false, saveUninitialized: true }));

const upload = multer({ dest: './public/uploads/' });

async function getMembers() {
    try {
        const data = await fs.readJson(DB_PATH);
        return Array.isArray(data) ? data.sort((a, b) => (b.score || 0) - (a.score || 0)) : [];
    } catch { return []; }
}

async function addLog(action) {
    const logs = await fs.readJson(LOG_PATH).catch(() => []);
    logs.unshift({ time: new Date().toLocaleString('fr-FR'), action });
    await fs.outputJson(LOG_PATH, logs.slice(0, 50));
}

app.get('/', async (req, res) => {
    if (!req.session.user) return res.render('auth', { pass: ADMIN_PASS });
    const members = await getMembers();
    const viewMember = req.query.view ? members.find(m => m.pseudo === req.query.view) : null;
    res.render('index', { user: req.session.user, members, viewMember });
});

app.post('/register', upload.fields([{name:'logo', maxCount:1}, {name:'photos', maxCount:3}]), async (req, res) => {
    const members = await getMembers();
    const newUser = { ...req.body, score: 0, 
        logo: req.files['logo'] ? req.files['logo'][0].filename : null,
        photos: req.files['photos'] ? req.files['photos'].map(f => f.filename) : []
    };
    members.push(newUser);
    await fs.outputJson(DB_PATH, members);
    req.session.user = newUser;
    res.redirect('/');
});

app.post('/update', upload.fields([{name:'logo', maxCount:1}, {name:'photos', maxCount:3}]), async (req, res) => {
    let members = await getMembers();
    const idx = members.findIndex(m => m.pseudo === req.session.user.pseudo);
    if (idx !== -1) {
        const updated = { ...members[idx], ...req.body };
        if (req.files['logo']) updated.logo = req.files['logo'][0].filename;
        if (req.files['photos'] && req.files['photos'].length > 0) updated.photos = req.files['photos'].map(f => f.filename);
        members[idx] = updated;
        req.session.user = updated;
        await fs.outputJson(DB_PATH, members);
    }
    res.redirect('/');
});

app.post('/login', async (req, res) => {
    const members = await getMembers();
    const user = members.find(m => m.pseudo === req.body.pseudo && m.pin === req.body.pin);
    if (user) req.session.user = user;
    res.redirect('/');
});

app.post('/rate/:pseudo', async (req, res) => {
    const members = await getMembers();
    const idx = members.findIndex(m => m.pseudo === req.params.pseudo);
    if (idx !== -1) {
        members[idx].score = (members[idx].score || 0) + parseInt(req.body.note);
        await fs.outputJson(DB_PATH, members);
    }
    res.redirect('/?view=' + req.params.pseudo);
});

//app.get('/admin', async (req, res) => {
 //   if (req.query.pass !== ADMIN_PASS) return res.send("Accès refusé.");
 // res.render('admin', { logs: await fs.readJson(LOG_PATH).catch(() => []), members: await getMembers(), pass: ADMIN_PASS });
//});

// Page de login Admin
app.get('/admin-login', (req, res) => {
    res.render('admin-auth');
});

// Vérification du mot de passe Admin
app.post('/admin-login', async (req, res) => {
    if (req.body.adminPass === ADMIN_PASS) {
        req.session.isAdmin = true;
        await addLog("ADMIN : Connexion au tableau de bord");
        res.redirect('/admin');
    } else {
        res.send("Mot de passe KEMET incorrect. <a href='/admin-login'>Réessayer</a>");
    }
});

// Page Admin Protégée
app.get('/admin', async (req, res) => {
    if (!req.session.isAdmin) return res.redirect('/admin-login');
    
    const logs = await fs.readJson(LOG_PATH).catch(() => []);
    const members = await getMembers();
    res.render('admin', { logs, members });
});


app.post('/delete/:pseudo', async (req, res) => {
    // Vérification de sécurité session
    if (!req.session.isAdmin) return res.status(403).send("Accès refusé");

    const pseudoToDelete = req.params.pseudo;
    let members = await getMembers();
    
    // Filtrage pour supprimer
    const initialCount = members.length;
    members = members.filter(m => m.pseudo !== pseudoToDelete);

    if (members.length < initialCount) {
        await fs.outputJson(DB_PATH, members);
        await addLog(`ADMIN : Suppression du membre ${pseudoToDelete}`);
    }

    res.redirect('/admin');
});



// Déconnexion Admin
app.get('/admin-logout', (req, res) => {
    req.session.isAdmin = false;
    res.redirect('/');
});



app.get('/logout', (req, res) => { req.session.destroy(); res.redirect('/'); });

app.listen(7000, () => console.log("KEMUDJA NETWORK ONLINE! Running on: http://0.0.0.0:7000"));
