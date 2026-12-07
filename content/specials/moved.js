const target = new URL(document.getElementById("moved-destination").href);
target.search = location.search;
target.hash = location.hash;
location.replace(target.href);
