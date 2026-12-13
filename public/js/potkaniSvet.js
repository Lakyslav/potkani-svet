import Router from "./paramHashRouter.js";
import Routes from "./routes.js";
import { initAuth, fillAuthorFields } from "./googleAuth.js";

window.router = new Router(Routes, "welcome");

function updateActiveLink() {
    const current = (window.location.hash || "#welcome").split("/")[0];

    document.querySelectorAll("#navbarNavDropdown .nav-link").forEach(link => {
        const isActive = link.getAttribute("href") === current;
        link.classList.toggle("active", isActive);

        if (isActive) {
            link.setAttribute("aria-current", "page");
        } else {
            link.removeAttribute("aria-current");
        }
    });    
}

window.addEventListener("hashchange", () => {
    updateActiveLink();
    fillAuthorFields();
});

updateActiveLink();
initAuth();