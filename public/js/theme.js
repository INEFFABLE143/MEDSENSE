(function(){
  var KEY="medsense-theme-v2",root=document.documentElement,t=null;
  try{t=localStorage.getItem(KEY)}catch(e){}
  if(t!=="dark"&&t!=="light")t="dark";
  root.setAttribute("data-theme",t);
  function label(b){var d=root.getAttribute("data-theme")==="dark";b.textContent=d?"☀️ Light":"🌙 Dark";b.setAttribute("aria-label","Switch to "+(d?"light":"dark")+" theme")}
  var was;addEventListener("beforeprint",function(){was=root.getAttribute("data-theme");root.setAttribute("data-theme","light")});
  addEventListener("afterprint",function(){root.setAttribute("data-theme",was)});
  document.addEventListener("DOMContentLoaded",function(){
    var b=document.createElement("button");b.type="button";b.className="theme-toggle";label(b);
    b.onclick=function(){var n=root.getAttribute("data-theme")==="dark"?"light":"dark";root.setAttribute("data-theme",n);try{localStorage.setItem(KEY,n)}catch(e){}label(b)};
    document.body.appendChild(b);
  });
})();
