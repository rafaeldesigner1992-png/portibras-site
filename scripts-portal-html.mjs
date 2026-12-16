// Gera dist/portal.html: mesma aplicação, mas com manifesto, ícones e título do Portal do Cliente já no HTML.
// Celulares leem o manifesto no momento de "instalar"; trocar via JavaScript depois chega tarde.
import { readFileSync, writeFileSync } from "node:fs";
let h = readFileSync("dist/index.html", "utf8");
const troca = (de, para) => { if (!h.includes(de)) throw new Error("trecho não encontrado: " + de); h = h.replace(de, para); };
troca('href="/manifest.webmanifest"', 'href="/portal.webmanifest"');
troca('href="/icons/apple-touch-icon.png"', 'href="/icons/portal-apple-touch-icon.png"');
troca('href="/icons/favicon-32.png"', 'href="/icons/portal-favicon-32.png"');
troca('content="PORTIBRAS" />', 'content="Portal PORTIBRAS" />');
h = h.replace(/<title>[\s\S]*?<\/title>/, "<title>Portal do Cliente · PORTIBRAS</title>");
h = h.replace(/<link rel="canonical"[^>]*>/, '<meta name="robots" content="noindex, nofollow" />');
writeFileSync("dist/portal.html", h);
console.log("dist/portal.html gerado");

// Tela de abertura: aparece no mesmo instante em que o app começa a abrir (HTML puro, sem esperar o JavaScript)
// e some com um fade assim que o conteúdo está montado (mínimo ~1,3 s para a animação ser vista; máximo 10 s).
const splash = `
<style>
#pt-splash{position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;background:radial-gradient(120% 80% at 50% 38%,#0f2a17 0%,#06110a 55%,#030604 100%);transition:opacity .55s ease,transform .55s ease,visibility .55s;overflow:hidden}
#pt-splash.sai{opacity:0;transform:scale(1.04);visibility:hidden;pointer-events:none}
#pt-splash .halo{position:absolute;width:520px;height:520px;border-radius:50%;background:radial-gradient(closest-side,rgba(94,234,138,.28),rgba(94,234,138,0) 70%);animation:pt-halo 2.6s ease-in-out infinite}
#pt-splash .card{position:relative;width:min(78vw,340px);padding:22px 24px;border-radius:30px;background:linear-gradient(160deg,#ffffff,#eef3ef);box-shadow:0 30px 80px -20px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.5) inset,0 0 60px rgba(94,234,138,.18);animation:pt-entra .9s cubic-bezier(.2,.9,.25,1.1) both;overflow:hidden}
#pt-splash .card img{display:block;width:100%;height:auto;animation:pt-flutua 3.2s ease-in-out 1s infinite}
#pt-splash .card::after{content:"";position:absolute;top:0;bottom:0;left:-60%;width:45%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.85),transparent);transform:skewX(-18deg);animation:pt-brilho 2.2s ease-in-out .9s infinite}
#pt-splash .barra{position:relative;width:min(46vw,170px);height:4px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden;animation:pt-sobe .8s ease .5s both}
#pt-splash .barra i{position:absolute;inset:0;width:40%;border-radius:99px;background:linear-gradient(90deg,#1a6b2f,#5eea8a);animation:pt-corre 1.3s ease-in-out infinite}
#pt-splash p{position:relative;margin:0;font:600 12px/1 system-ui,-apple-system,sans-serif;letter-spacing:.28em;text-transform:uppercase;color:rgba(255,255,255,.55);animation:pt-sobe .8s ease .7s both}
@keyframes pt-entra{from{opacity:0;transform:translateY(24px) scale(.86)}to{opacity:1;transform:none}}
@keyframes pt-sobe{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes pt-flutua{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes pt-brilho{0%{left:-60%}60%,100%{left:130%}}
@keyframes pt-halo{0%,100%{transform:scale(.9);opacity:.7}50%{transform:scale(1.12);opacity:1}}
@keyframes pt-corre{0%{transform:translateX(-110%)}100%{transform:translateX(260%)}}
@media (prefers-reduced-motion:reduce){#pt-splash *,#pt-splash .card::after{animation:none!important}}
</style>
<div id="pt-splash" role="status" aria-label="Abrindo o Portal do Cliente">
  <div class="halo"></div>
  <div class="card"><img src="/icons/portibras-logo.png" alt="Portibras" width="1488" height="382" fetchpriority="high" /></div>
  <div class="barra"><i></i></div>
  <p>Portal do Cliente</p>
</div>
<script>
(function(){
  var ini=Date.now(), el=document.getElementById("pt-splash"), feito=false;
  function fechar(){
    if(feito||!el) return; feito=true;
    var resta=Math.max(0,1300-(Date.now()-ini));
    setTimeout(function(){ el.classList.add("sai"); setTimeout(function(){ if(el.parentNode) el.parentNode.removeChild(el); },700); },resta);
  }
  function pronto(){ var r=document.getElementById("root"); return r&&r.childElementCount>0&&!/Carregando/i.test(r.textContent||"")&&r.textContent.trim().length>20; }
  function checar(){ if(pronto()) fechar(); }
  var r=document.getElementById("root");
  if(r){ new MutationObserver(checar).observe(r,{childList:true,subtree:true,characterData:true}); }
  setInterval(checar,400);
  setTimeout(fechar,10000);
})();
</script>`;
let h2 = readFileSync("dist/portal.html", "utf8");
h2 = h2.replace('<div id="root"></div>', splash + '\n    <div id="root"></div>');
if (!h2.includes('id="pt-splash"')) throw new Error("splash não inserida");
writeFileSync("dist/portal.html", h2);
console.log("splash adicionada ao portal.html");
