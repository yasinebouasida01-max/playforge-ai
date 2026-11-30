require("dotenv").config();
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const QRCode = require("qrcode");
const Anthropic = require("@anthropic-ai/sdk");
const crypto = require("crypto");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

const sessions = new Map();
const adminTokens = new Set();
const games = {
  quiz: { title: "Quick Quiz", description: "Race to answer questions correctly.", duration: 35 },
  reaction: { title: "Reaction Rush", description: "Tap as soon as the signal turns green.", duration: 20 },
  memory: { title: "Memory Matrix", description: "Remember the sequence and repeat it.", duration: 30 },
  word: { title: "Word Sprint", description: "Solve a quick word challenge.", duration: 35 }
};

function makeCode() { return Math.random().toString(36).slice(2, 7).toUpperCase(); }
function safeSession(s) {
  return { code: s.code, game: s.game, status: s.status,
    players: [...s.players.values()].map(p => ({ id:p.id, name:p.name, status:p.status, score:p.score })),
    requests: [...s.players.values()].filter(p => p.status === "pending").map(p => ({id:p.id,name:p.name})),
    createdAt: s.createdAt };
}
function getSession(code) { return sessions.get(String(code || "").toUpperCase()); }
function isAdmin(req) { return adminTokens.has((req.headers.authorization || "").replace("Bearer ", "")); }
function requireAdmin(req,res,next) { if (!isAdmin(req)) return res.status(401).json({error:"Moderator access required"}); next(); }

app.post("/api/admin/login", (req,res) => {
  const expected = process.env.ADMIN_PASSWORD || "playforge-demo";
  if (!req.body || req.body.password !== expected) return res.status(401).json({error:"Incorrect password"});
  const token = crypto.randomBytes(24).toString("hex"); adminTokens.add(token);
  res.json({token});
});
app.post("/api/sessions", requireAdmin, async (req,res) => {
  const game = games[req.body.game];
  if (!game) return res.status(400).json({error:"Choose a valid game"});
  let code = makeCode(); while (sessions.has(code)) code = makeCode();
  const s = {code, game:req.body.game, status:"waiting", players:new Map(), createdAt:Date.now(), startedAt:null};
  sessions.set(code,s);
  const origin = req.body.origin || `http://localhost:${process.env.PORT || 3000}`;
  const joinUrl = `${origin}/?join=${code}`;
  const qr = await QRCode.toDataURL(joinUrl, {width:320, margin:2, color:{dark:"#101329",light:"#ffffff"}});
  res.json({session:safeSession(s), qr, joinUrl});
});
app.get("/api/sessions/:code", (req,res) => {
  const s = getSession(req.params.code);
  if (!s) return res.status(404).json({error:"Session not found"});
  res.json({code:s.code,game:s.game,status:s.status});
});
app.post("/api/ai/generate", async (req,res) => {
  const idea = String(req.body.idea || "").slice(0,4000);
  if (!idea.trim()) return res.status(400).json({error:"Describe your game idea first"});
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.json({mode:"demo", text:"AI API is not configured yet. Add ANTHROPIC_API_KEY to .env to enable live Claude generation. Here is a starter design based on your idea:\n\nCore loop: explain the objective, let players take one clear action, award points for progress, and show a restart option.\n\nSuggested build: HTML for the game screen, CSS for the visual style, and JavaScript for state, scoring, and controls.", html: starterGame(idea)});
  }
  try {
    const client = new Anthropic({apiKey:process.env.ANTHROPIC_API_KEY});
    const msg = await client.messages.create({
      model:"claude-3-5-sonnet-20241022", max_tokens:3500,
      system:"You are PLAYFORGE AI, a helpful beginner-friendly game development assistant. Return concise design guidance and a complete self-contained HTML game prototype. Output valid JSON only with keys 'explanation' and 'html'. The HTML must be self-contained, harmless, responsive, and suitable for an iframe sandbox. Do not use external scripts, network requests, or browser storage.",
      messages:[{role:"user",content:`Create a simple playable browser mini-game from this idea: ${idea}`}]
    });
    const raw = msg.content.map(c=>c.text || "").join("");
    const clean = raw.replace(/^```json\s*/,"").replace(/\s*```$/,"");
    const parsed = JSON.parse(clean);
    res.json({mode:"live",text:parsed.explanation,html:parsed.html});
  } catch(e) { console.error(e); res.status(500).json({error:"AI generation failed. Check your API key and try again."}); }
});
function starterGame(idea) {
  const title = idea.replace(/[<>&"']/g,"").slice(0,45) || "My Mini Game";
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#11152d;color:white;font:16px Arial;display:grid;place-items:center;min-height:100vh;text-align:center}.card{background:#20264a;padding:28px;border-radius:20px;max-width:420px}button{background:#a78bfa;color:#11152d;border:0;border-radius:12px;padding:14px 22px;font-weight:bold;cursor:pointer}#score{font-size:42px;color:#67e8f9}</style></head><body><div class="card"><h1>${title}</h1><p>Tap the button as many times as you can!</p><div id="score">0</div><p id="time">10 seconds</p><button id="tap">TAP TO SCORE</button><script>let s=0,t=10,run=false;const b=document.getElementById('tap');b.onclick=()=>{if(!run){run=true;let x=setInterval(()=>{t--;document.getElementById('time').textContent=t+' seconds';if(t<=0){clearInterval(x);b.disabled=true;b.textContent='Finished!';}},1000)}if(t>0){s++;document.getElementById('score').textContent=s}};</script></div></body></html>`;
}

io.on("connection", socket => {
  socket.on("join:request", ({code,name}) => {
    const s=getSession(code); if(!s || s.status!=="waiting") return socket.emit("join:error","This session is unavailable.");
    name=String(name||"").trim().slice(0,18); if(!name) return socket.emit("join:error","Enter a nickname.");
    if([...s.players.values()].some(p=>p.name.toLowerCase()===name.toLowerCase())) return socket.emit("join:error","That nickname is already taken.");
    const p={id:socket.id,name,status:"pending",score:0}; s.players.set(socket.id,p); socket.join(s.code);
    socket.emit("join:pending",{code:s.code,name});
    io.to("admin:"+s.code).emit("session:update",safeSession(s));
  });
  socket.on("admin:watch", ({code,token}) => {
    if(!adminTokens.has(token)) return;
    const s=getSession(code); if(!s) return;
    socket.join("admin:"+s.code); socket.emit("session:update",safeSession(s));
  });
  socket.on("admin:decision", ({code,playerId,approve,token}) => {
    if(!adminTokens.has(token)) return;
    const s=getSession(code), p=s && s.players.get(playerId); if(!p || p.status!=="pending") return;
    if(approve) { p.status="approved"; io.to(playerId).emit("join:approved",{code:s.code,game:games[s.game].title}); }
    else { p.status="rejected"; io.to(playerId).emit("join:rejected"); s.players.delete(playerId); }
    io.to("admin:"+s.code).emit("session:update",safeSession(s));
  });
  socket.on("admin:start", ({code,token}) => {
    const s=getSession(code); if(!adminTokens.has(token)||!s) return;
    s.status="playing"; s.startedAt=Date.now();
    io.to(s.code).emit("game:started",{game:s.game,title:games[s.game].title,players:[...s.players.values()].filter(p=>p.status==="approved").map(p=>({id:p.id,name:p.name}))});
    io.to("admin:"+s.code).emit("session:update",safeSession(s));
  });
  socket.on("game:score", ({code,score}) => {
    const s=getSession(code), p=s&&s.players.get(socket.id); if(!s||!p||p.status!=="approved"||s.status!=="playing") return;
    p.score=Math.max(p.score,Math.min(100000,Number(score)||0));
    io.to(s.code).emit("leaderboard:update", [...s.players.values()].filter(x=>x.status==="approved").map(x=>({name:x.name,score:x.score})).sort((a,b)=>b.score-a.score));
    io.to("admin:"+s.code).emit("session:update",safeSession(s));
  });
  socket.on("admin:finish", ({code,token}) => {
    const s=getSession(code); if(!adminTokens.has(token)||!s) return;
    s.status="results";
    const results=[...s.players.values()].filter(p=>p.status==="approved").map(p=>({name:p.name,score:p.score})).sort((a,b)=>b.score-a.score);
    io.to(s.code).emit("game:results",results);
    io.to("admin:"+s.code).emit("session:update",safeSession(s));
  });
  socket.on("disconnect",()=>{ for(const s of sessions.values()){ if(s.players.has(socket.id)){s.players.delete(socket.id);io.to("admin:"+s.code).emit("session:update",safeSession(s));}}});
});

const port=process.env.PORT||3000;
server.listen(port,()=>console.log(`PLAYFORGE AI running at http://localhost:${port}`));
