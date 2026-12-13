import Mustache from "./mustache.js";
import OpinionsHandlerMustache from "./opinionsHandlerMustache.js";
import articleFormsHandler, { BLOG_TAG } from "./articleFormsHandler.js";
import { fillAuthorFields, getAvatarForAuthor } from "./googleAuth.js";
//an array, defining the routes

export default [

    {
        //the part after '#' in the url (so-called fragment):
        hash: "welcome",
        //id of the target html element:
        target: "router-view",
        //the function that renders content to the target html element:
        getTemplate: (targetElm) =>
            document.getElementById(targetElm).innerHTML =
                document.getElementById("template-welcome").innerHTML
    },

    {
        hash: "articles",
        target: "router-view",
        getTemplate: fetchAndDisplayArticles
    },

    {
        hash: "addOpinion",
        target: "router-view",
        // Zobrazí formulár na pridanie názoru a napojí naň obsluhu odoslania.
        getTemplate: (targetElm) => {
            document.getElementById(targetElm).innerHTML =
                document.getElementById("template-addOpinion").innerHTML;
            new OpinionsHandlerMustache("opinionForm", null, "template-opinions").init();
        }
    },
    {
        hash: "opinions",
        target: "router-view",
        // Zobrazí zoznam názorov uložených v prehliadači.
        getTemplate: (targetElm) => {
            new OpinionsHandlerMustache(null, targetElm, "template-opinions").init();
        }
    },
    {
        hash:"article",
        target:"router-view",
        getTemplate: fetchAndDisplayArticleDetail
    },   
    {
        hash:"artEdit",
        target:"router-view",
        getTemplate: editArticle
    },
    {
        hash: "artInsert",
        target: "router-view",
        getTemplate: insertArticle
    },
    {
        hash: "artDelete",
        target: "router-view",
        getTemplate: deleteArticle
    },
    {
        hash: "cageCalculator",
        target: "router-view",
        getTemplate: renderCageCalculator
    },
];

const urlBase = "https://wt.kpi.fei.tuke.sk/api";
const articlesPerPage = 20;
const commentsPerPage = 10;
let onlyMyArticles = true;
let sortArticlesNewestFirst = true;
let filterTag = "";
let filterAuthor = "";
let articlesRequestId = 0; // aby pomalá staršia odpoveď neprepísala novšiu


// Z HTML obsahu článku urobí krátku textovú ukážku (bez značiek a obrázkov).
function makeExcerpt(html, maxLength = 200) {
    const spaced = String(html || "").replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>|<br\s*\/?>/gi, "$& ");
    const doc = new DOMParser().parseFromString(spaced, "text/html");
    doc.querySelectorAll("script, style, figcaption").forEach(elm => elm.remove());
    const text = doc.body.textContent.replace(/\s+/g, " ").trim();

    if (text.length <= maxLength) return text;

    const cut = text.slice(0, maxLength + 1);
    const lastSpace = cut.lastIndexOf(" ");
    return cut.slice(0, lastSpace > 0 ? lastSpace : maxLength).replace(/[\s.,;:!?–-]+$/, "") + "…";
}

// porovnávanie bez ohľadu na veľkosť písmen a diakritiku
function normalizeText(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

// Stiahne údaje z adresy a vráti ich ako objekt, pri chybe servera vyhodí výnimku.
async function getJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Chyba ${response.status}: ${response.statusText}`);
    return response.json();
}

// Server nevie hľadať podľa autora, preto načítame všetky články a filtrujeme v prehliadači.
async function findFilteredArticles() {
    let all = [];
    let total = 0;
    do {
        const tag = onlyMyArticles ? `tag=${BLOG_TAG}&` : "";
        const page = await getJson(`${urlBase}/article?${tag}offset=${all.length}&max=100`);
        total = Number(page.meta.totalCount) || 0;
        if (page.articles.length === 0) break;
        all = all.concat(page.articles);
    } while (all.length < total);

    const wantedAuthor = normalizeText(filterAuthor);
    if (wantedAuthor) {
        all = all.filter(article => normalizeText(article.author) === wantedAuthor);
    }

    const wantedTag = normalizeText(filterTag);
    if (wantedTag) {
        // kľúčové slová sú v detaile článku, sťahujeme ich po 10 naraz
        const matching = [];
        for (let i = 0; i < all.length; i += 10) {
            const batch = await Promise.all(all.slice(i, i + 10).map(async article => {
                const detail = await getJson(`${urlBase}/article/${article.id}`).catch(() => null);
                const found = (detail?.tags || []).some(t => t !== BLOG_TAG && normalizeText(t) === wantedTag);
                return found ? article : null;
            }));
            matching.push(...batch.filter(Boolean));
        }
        all = matching;
    }

    return all; // od najstaršieho po najnovší
}

// Zobrazí stránkovaný zoznam článkov podľa zvoleného zoradenia a filtrov.
function fetchAndDisplayArticles(targetElm, offsetFromHash, totalCountFromHash) {
    const logicalOffset = Number(offsetFromHash) || 0;
    const knownTotal = Number(totalCountFromHash) || 0;

    // Nastaví text a ikonu tlačidla podľa aktuálneho zoradenia článkov.
    function updateSortButtonText() {
        const btnSort = document.getElementById("btnSortArticles");
        if (btnSort) {
            btnSort.innerHTML = sortArticlesNewestFirst
                ? '<i class="bi bi-sort-down"></i> Najnovšie najprv'
                : '<i class="bi bi-sort-up"></i> Najstaršie najprv';
        }
    }

    // Napojí udalosti na tlačidlo zoradenia a na prvky filtra.
    function bindControls() {
        const btnSort = document.getElementById("btnSortArticles");
        if (btnSort) {
            updateSortButtonText();
            btnSort.onclick = () => {
                sortArticlesNewestFirst = !sortArticlesNewestFirst;
                if (window.location.hash === "#articles") {
                    fetchAndDisplayArticles(targetElm, 0, 0);
                } else {
                    window.location.hash = "#articles";
                }
            };
        }

        const filterForm = document.getElementById("articleFilterForm");
        if (filterForm) {
            const chkOnlyMine = document.getElementById("chkOnlyMyArticles");
            const tagInput = document.getElementById("filterTag");
            const authorInput = document.getElementById("filterAuthor");

            let typingTimer;
            // Prečíta hodnoty z filtra a nanovo načíta zoznam článkov.
            const applyFilter = () => {
                clearTimeout(typingTimer);
                if (!filterForm.isConnected) return; // používateľ medzitým odišiel zo stránky
                onlyMyArticles = chkOnlyMine.checked;
                filterTag = tagInput.value.trim();
                filterAuthor = authorInput.value.trim();
                showLoading();
                if (window.location.hash === "#articles") {
                    fetchAndDisplayArticles(targetElm, 0, 0);
                } else {
                    window.location.hash = "#articles";
                }
            };

            // filtruje sa samo: prepínač hneď, textové polia krátko po dopísaní
            chkOnlyMine.onchange = applyFilter;
            tagInput.oninput = authorInput.oninput = () => {
                clearTimeout(typingTimer);
                typingTimer = setTimeout(applyFilter, 500);
            };
            filterForm.onsubmit = (event) => {
                event.preventDefault();
                applyFilter();
            };
            document.getElementById("btnClearFilter").onclick = () => {
                chkOnlyMine.checked = true;
                tagInput.value = "";
                authorInput.value = "";
                applyFilter();
            };
        }
    }

    const requestId = ++articlesRequestId;
    const isOutdated = () => requestId !== articlesRequestId || !window.location.hash.startsWith("#articles");

    // Vráti aktuálne nastavenie filtra pre šablónu vrátane počtu aktívnych filtrov.
    function filterView() {
        return {
            onlyMyArticles,
            filterTag,
            filterAuthor,
            activeFilters: [filterTag, filterAuthor, !onlyMyArticles].filter(Boolean).length
        };
    }

    // karta s kolieskom; ak je už hlavička s filtrom na stránke, ostane otvorená
    function showLoading() {
        const card = `
            <div class="card border-potkan shadow-sm bg-white bg-opacity-75 my-3">
                <div class="card-body text-center py-4" role="status">
                    <div class="spinner-border text-potkan mb-2" aria-hidden="true"></div>
                    <p class="mb-0 text-potkan fw-semibold">Filtrujem články…</p>
                </div>
            </div>`;
        const target = document.getElementById(targetElm);
        const form = document.getElementById("articleFilterForm");

        if (form && target.contains(form)) {
            const column = form.closest(".col-12");
            while (column.children.length > 1) column.lastElementChild.remove();
            column.insertAdjacentHTML("beforeend", card);
        } else {
            target.innerHTML = `
                <div class="row justify-content-center">
                    <div class="col-12 col-md-10 col-lg-8 bg-light text-dark bg-opacity-75 px-4 py-2 rounded">
                        <h2 class="mt-2 mb-3">Články</h2>
                        ${card}
                    </div>
                </div>`;
        }
    }

    // Zobrazí chybové hlásenie namiesto zoznamu článkov.
    function showError(msg) {
        document.getElementById(targetElm).innerHTML =
            Mustache.render(
                document.getElementById("template-articles-error").innerHTML,
                { errMessage: msg }
            );
    }

    // doplní stránkovanie a ukážky a vykreslí zoznam
    function renderArticles(data, actualTotal) {
        Object.assign(data, filterView());
        data.hasPrevious = logicalOffset > 0;
        data.hasNext = logicalOffset + articlesPerPage < actualTotal;
        data.previousLink = `#articles/${Math.max(0, logicalOffset - articlesPerPage)}/${actualTotal}`;
        data.nextLink = `#articles/${logicalOffset + articlesPerPage}/${actualTotal}`;

        const excerpts = data.articles.map(article =>
            getJson(`${urlBase}/article/${article.id}`)
                .then(detail => article.excerpt = makeExcerpt(detail.content))
                .catch(() => article.excerpt = "Obsah článku sa nepodarilo načítať.")
        );

        Promise.all(excerpts).then(() => {
            if (isOutdated()) return;
            showList(data);
            bindControls();
        });
    }

    // Vykreslí zoznam článkov tak, aby otvorená ponuka filtra ostala zachovaná.
    function showList(data) {
        const target = document.getElementById(targetElm);
        const html = Mustache.render(document.getElementById("template-articles").innerHTML, data);
        const oldForm = document.getElementById("articleFilterForm");

        if (!oldForm || !target.contains(oldForm)) {
            target.innerHTML = html;
            return;
        }

        // hlavička s filtrom ostáva, vymení sa iba všetko pod ňou
        const fresh = document.createElement("div");
        fresh.innerHTML = html;
        const column = oldForm.closest(".col-12");
        const freshColumn = fresh.querySelector("#articleFilterForm").closest(".col-12");

        while (column.children.length > 1) column.lastElementChild.remove();
        column.append(...Array.from(freshColumn.children).slice(1));

        const button = document.getElementById("btnFilterArticles");
        button.innerHTML = fresh.querySelector("#btnFilterArticles").innerHTML;
    }

    // Stiahne zo servera jednu stránku článkov.
    function fetchArticlesPage(total) {
        // Server vracia články od najstaršieho po najnovší.
        // Ak chceme "Najnovšie najprv" (sortArticlesNewestFirst === true), berieme ich od konca zoznamu (rovnako ako pri komentároch).
        let serverOffset = logicalOffset;
        let fetchMax = articlesPerPage;

        if (sortArticlesNewestFirst && total > 0) {
            fetchMax = Math.min(articlesPerPage, Math.max(0, total - logicalOffset));
            serverOffset = Math.max(0, total - logicalOffset - articlesPerPage);
        }

        const params = [];
        if (onlyMyArticles) params.push(`tag=${BLOG_TAG}`);
        if (serverOffset > 0) params.push(`offset=${serverOffset}`);
        params.push(`max=${fetchMax}`);

        const url = `${urlBase}/article?${params.join("&")}`;

        const ajax = new XMLHttpRequest();
        ajax.addEventListener("load", function () {
            if (this.status == 200) {
                const responseJSON = JSON.parse(this.responseText);
                const actualTotal = Number(responseJSON.meta.totalCount);

                if (sortArticlesNewestFirst && Array.isArray(responseJSON.articles)) {
                    responseJSON.articles.reverse();
                }

                // Odkazy na detail musia niesť logicalOffset, aby návrat "Späť" vrátil na správnu stranu
                responseJSON.articles = responseJSON.articles.map(article => ({
                    ...article,
                    detailLink: `#article/${article.id}/${logicalOffset}/${actualTotal}`
                }));

                renderArticles(responseJSON, actualTotal);
            } else {
                showError(this.responseText);
            }
        });
        ajax.open("GET", url, true);
        ajax.send();
    }

    if (filterTag || filterAuthor) {
        showLoading();
        findFilteredArticles()
            .then(found => {
                if (isOutdated()) return;
                if (sortArticlesNewestFirst) found.reverse();
                const articles = found
                    .slice(logicalOffset, logicalOffset + articlesPerPage)
                    .map(article => ({ ...article, detailLink: `#article/${article.id}/${logicalOffset}/${found.length}` }));
                renderArticles({ articles }, found.length);
            })
            .catch(error => { if (!isOutdated()) showError(error.message); });
        return;
    }

    // Pri "Najnovšie najprv" si najprv vždy zistíme aktuálny totalCount (počet v URL môže byť zastaraný)
    if (sortArticlesNewestFirst) {
        const countParams = onlyMyArticles ? `?tag=${BLOG_TAG}&max=1` : `?max=1`;
        const countAjax = new XMLHttpRequest();
        countAjax.addEventListener("load", function () {
            if (this.status == 200) {
                const countJSON = JSON.parse(this.responseText);
                fetchArticlesPage(Number(countJSON.meta.totalCount) || 0);
            } else {
                showError(this.responseText);
            }
        });
        countAjax.open("GET", `${urlBase}/article${countParams}`, true);
        countAjax.send();
    } else {
        fetchArticlesPage(knownTotal);
    }
}

// Ku každému článku doplní odkaz na jeho detail.
function addArtDetailLink2ResponseJson(responseJSON){
  responseJSON.articles = responseJSON.articles.map(
    article =>(
     {
       ...article,
       detailLink:`#article/${article.id}/${responseJSON.meta.offset}/${responseJSON.meta.totalCount}`
     }
    )
  );
} 

// Zobrazí detail článku aj s komentármi.
function fetchAndDisplayArticleDetail(targetElm, artIdFromHash, offsetFromHash, totalCountFromHash, commentOffsetFromHash, commentTotalCountFromHash) {
    fetchAndProcessArticle(targetElm, artIdFromHash, offsetFromHash, totalCountFromHash, false, commentOffsetFromHash, commentTotalCountFromHash);
}   

/**
- Gets an article record from a server and processes it to html according to 
- the value of the forEdit parameter. Assumes existence of the urlBase global variable
- with the base of the server url (e.g. "https://wt.kpi.fei.tuke.sk/api"),
- availability of the Mustache.render() function and Mustache templates )
- with id="template-article" (if forEdit=false) and id="template-article-form" (if forEdit=true).
- @param targetElm - id of the element to which the acquired article record 
-                    will be rendered using the corresponding template
- @param artIdFromHash - id of the article to be acquired
- @param offsetFromHash - current offset of the article list display to which the user should return
- @param totalCountFromHash - total number of articles on the server
- @param forEdit - if false, the function renders the article to HTML using 
-                            the template-article for display.
-                  If true, it renders using template-article-form for editing.
 */
function fetchAndProcessArticle(targetElm, artIdFromHash, offsetFromHash, totalCountFromHash, forEdit, commentOffsetFromHash, commentTotalCountFromHash) {
    const url = `${urlBase}/article/${artIdFromHash}`;

    // Spracuje odpoveď servera a zobrazí článok alebo formulár na jeho úpravu.
    function reqListener() {
        console.log(this.responseText);
        if (this.status == 200) {
            const responseJSON = JSON.parse(this.responseText);
            if (responseJSON.tags) {
                responseJSON.tags = responseJSON.tags.filter(tag => tag !== BLOG_TAG);
            }
            if (forEdit) {
                responseJSON.formTitle = "Article Edit";
                responseJSON.submitBtTitle = "Save article";
                responseJSON.backLink = `#article/${artIdFromHash}/${offsetFromHash}/${totalCountFromHash}`;

                document.getElementById(targetElm).innerHTML =
                    Mustache.render(
                        document.getElementById("template-article-form").innerHTML,
                        responseJSON
                    );
                if (!window.artFrmHandler) {
                    window.artFrmHandler = new articleFormsHandler("https://wt.kpi.fei.tuke.sk/api");
                }
                window.artFrmHandler.assignFormAndArticle("articleForm", "hiddenElm", artIdFromHash, offsetFromHash, totalCountFromHash);
                fillAuthorFields();
            } else {    
                responseJSON.backLink = `#articles/${offsetFromHash}/${totalCountFromHash}`;
                responseJSON.editLink = `#artEdit/${responseJSON.id}/${offsetFromHash}/${totalCountFromHash}`;
                responseJSON.deleteLink = `#artDelete/${responseJSON.id}/${offsetFromHash}/${totalCountFromHash}`;

                document.getElementById(targetElm).innerHTML =
                    Mustache.render(
                        document.getElementById("template-article").innerHTML,
                        responseJSON
                    );
                initComments("comments", artIdFromHash, offsetFromHash, totalCountFromHash, commentOffsetFromHash, commentTotalCountFromHash);
                fillAuthorFields();
            }
        } else {
            const errMsgObj = { errMessage: this.responseText };
            document.getElementById(targetElm).innerHTML =
                Mustache.render(
                    document.getElementById("template-articles-error").innerHTML,
                    errMsgObj
                );
        }
    }

    console.log(url);
    var ajax = new XMLHttpRequest(); 
    ajax.addEventListener("load", reqListener); 
    ajax.open("GET", url, true); 
    ajax.send();
}

let commentsNewestFirst = false;

// Stiahne a zobrazí jednu stránku komentárov k článku.
function loadComments(commentsElm, artId, artOffset, artTotalCount, commentOffsetFromHash, commentTotalCountFromHash) {
    const logicalOffset = Number(commentOffsetFromHash) || 0;
    const knownTotal = Number(commentTotalCountFromHash) || 0;

    // Zobrazí chybové hlásenie namiesto komentárov.
    function showError(msg) {
        document.getElementById(commentsElm).innerHTML =
            Mustache.render(
                document.getElementById("template-articles-error").innerHTML,
                { errMessage: msg }
            );
    }

    // Stiahne zo servera zvolenú stránku komentárov a vykreslí ju.
    function fetchCommentsPage(total) {
        let serverOffset = logicalOffset;
        let fetchMax = commentsPerPage;

        if (commentsNewestFirst && total > 0) {
            fetchMax = Math.min(commentsPerPage, Math.max(0, total - logicalOffset));
            serverOffset = Math.max(0, total - logicalOffset - commentsPerPage);
        }

        const urlQuery = serverOffset > 0
            ? `?offset=${serverOffset}&max=${fetchMax}`
            : `?max=${fetchMax}`;
        const url = `${urlBase}/article/${artId}/comment${urlQuery}`;

        const ajax = new XMLHttpRequest();
        ajax.addEventListener("load", function () {
            if (this.status == 200) {
                const responseJSON = JSON.parse(this.responseText);
                const actualTotal = Number(responseJSON.meta.totalCount);

                responseJSON.hasPrevious = logicalOffset > 0;
                responseJSON.hasNext = logicalOffset + commentsPerPage < actualTotal;
                responseJSON.previousLink = `#article/${artId}/${artOffset}/${artTotalCount}/${Math.max(0, logicalOffset - commentsPerPage)}/${actualTotal}`;
                responseJSON.nextLink = `#article/${artId}/${artOffset}/${artTotalCount}/${logicalOffset + commentsPerPage}/${actualTotal}`;

                let commentsList = responseJSON.comments;
                if (commentsNewestFirst) {
                    commentsList = [...commentsList].reverse();
                }

                responseJSON.comments = commentsList.map(
                    comment => (
                        {
                            ...comment,
                            photoUrl: getAvatarForAuthor(comment.author),
                            createdDate: comment.dateCreated
                                ? new Date(comment.dateCreated).toLocaleString("sk-SK")
                                : ""
                        }
                    )
                );
                document.getElementById(commentsElm).innerHTML =
                    Mustache.render(
                        document.getElementById("template-comments").innerHTML,
                        responseJSON
                    );
            } else {
                showError(this.responseText || `Chyba ${this.status}: ${this.statusText}`);
            }
        });
        ajax.addEventListener("error", () => showError("Chyba siete pri načítaní komentárov."));
        ajax.open("GET", url, true);
        ajax.send();
    }

    if (commentsNewestFirst && knownTotal === 0) {
        const countAjax = new XMLHttpRequest();
        countAjax.addEventListener("load", function () {
            if (this.status == 200) {
                const countJSON = JSON.parse(this.responseText);
                fetchCommentsPage(Number(countJSON.meta.totalCount) || 0);
            } else {
                showError(this.responseText || `Chyba ${this.status}: ${this.statusText}`);
            }
        });
        countAjax.addEventListener("error", () => showError("Chyba siete pri načítaní komentárov."));
        countAjax.open("GET", `${urlBase}/article/${artId}/comment?max=1`, true);
        countAjax.send();
    } else {
        fetchCommentsPage(knownTotal);
    }
}

// Napojí tlačidlá a formulár komentárov a načíta komentáre.
function initComments(commentsElm, artId, artOffset, artTotalCount, commentOffsetFromHash, commentTotalCountFromHash) {
    const safeArtOffset = artOffset ?? 0;
    const safeArtTotal = artTotalCount ?? 0;

    const commentForm = document.getElementById("commentForm");
    const btAddComment = document.getElementById("btAddComment");
    const btCancelComment = document.getElementById("btCancelComment");
    const btSortComments = document.getElementById("btSortComments");

    // Nastaví text a ikonu tlačidla podľa zoradenia komentárov.
    function updateSortButtonUI() {
        if (!btSortComments) return;
        if (commentsNewestFirst) {
            btSortComments.innerHTML = `<i class="bi bi-sort-down" aria-hidden="true"></i> Najnovšie najprv`;
        } else {
            btSortComments.innerHTML = `<i class="bi bi-sort-up" aria-hidden="true"></i> Najstaršie najprv`;
        }
    }

    updateSortButtonUI();

    if (btSortComments) {
        btSortComments.onclick = () => {
            commentsNewestFirst = !commentsNewestFirst;
            updateSortButtonUI();

            const firstPageHash = `#article/${artId}/${safeArtOffset}/${safeArtTotal}`;
            if (window.location.hash === firstPageHash) {
                loadComments(commentsElm, artId, safeArtOffset, safeArtTotal, 0, 0);
            } else {
                window.location.hash = firstPageHash;
            }
        };
    }

    // zobrazenie formulára, tlačidlo "Pridať komentár" sa skryje
    btAddComment.onclick = () => {
        commentForm.classList.remove("hiddenElm");
        btAddComment.classList.add("hiddenElm");
    };

    // skrytie formulára, tlačidlo "Pridať komentár" sa znova zobrazí
    btCancelComment.onclick = () => {
        commentForm.reset();
        commentForm.classList.add("hiddenElm");
        btAddComment.classList.remove("hiddenElm");
        fillAuthorFields();
    };

    // Skontroluje nový komentár a odošle ho na server.
    commentForm.onsubmit = (event) => {
        event.preventDefault();

        const commentData = {
            author: document.getElementById("cauthor").value.trim(),
            text:   document.getElementById("ctext").value.trim()
        };

        if (!commentData.text) {
            window.alert("Prosím, napíšte text komentára.");
            return;
        }

        if (!commentData.author) {
            commentData.author = "Anonymous";
        }

        // Po odpovedi servera obnoví komentáre alebo ohlási chybu.
        function reqListener() {
            if (this.status === 200 || this.status === 201) {
                btCancelComment.onclick(); // zatvorí a vyčistí formulár
                const firstPageHash = `#article/${artId}/${safeArtOffset}/${safeArtTotal}`;
                if (window.location.hash === firstPageHash) {
                    loadComments(commentsElm, artId, safeArtOffset, safeArtTotal, 0, 0);
                } else {
                    window.location.hash = firstPageHash;
                }
            } else {
                window.alert(`Komentár sa nepodarilo uložiť. Chyba ${this.status}: ${this.statusText}`);
            }
        }

        const ajax = new XMLHttpRequest();
        ajax.addEventListener("load", reqListener);
        ajax.addEventListener("error", () => window.alert("Chyba siete pri ukladaní komentára."));
        ajax.open("POST", `${urlBase}/article/${artId}/comment`, true);
        ajax.setRequestHeader("Content-Type", "application/json;charset=utf-8");
        ajax.send(JSON.stringify(commentData));
    };

    loadComments(commentsElm, artId, safeArtOffset, safeArtTotal, commentOffsetFromHash, commentTotalCountFromHash);
}

// Zobrazí formulár na úpravu existujúceho článku.
function editArticle(targetElm, artIdFromHash, offsetFromHash, totalCountFromHash) {
    fetchAndProcessArticle(...arguments,true);
}     


// Zobrazí prázdny formulár na pridanie nového článku.
function insertArticle(targetElm) {
    const data = {
        formTitle: "Add article",
        submitBtTitle: "Save article",
        backLink: "#articles"
    };

    document.getElementById(targetElm).innerHTML =
        Mustache.render(
            document.getElementById("template-article-form").innerHTML,
            data
        );

    if (!window.artFrmHandler) {
        window.artFrmHandler = new articleFormsHandler(urlBase);
    }
    window.artFrmHandler.assignFormAndArticle("articleForm", "hiddenElm", -1, 0, 0);
}


// Po potvrdení vymaže článok zo servera.
function deleteArticle(targetElm, artIdFromHash, offsetFromHash, totalCountFromHash) {
    const url = `${urlBase}/article/${artIdFromHash}`;

    if (!window.confirm("Naozaj chcete vymazať tento článok?")) {
        window.location.hash = `#article/${artIdFromHash}/${offsetFromHash}/${totalCountFromHash}`;
        return;
    }

    // Po odpovedi servera sa vráti na zoznam článkov alebo ohlási chybu.
    function reqListener() {
        if (this.status === 200 || this.status === 204) {
            window.alert("Článok bol úspešne vymazaný.");
            window.location.hash = `#articles/${offsetFromHash}/${totalCountFromHash}`;
        } else {
            const errMsgObj = { errMessage: this.responseText || `Chyba ${this.status}: ${this.statusText}` };
            document.getElementById(targetElm).innerHTML =
                Mustache.render(
                    document.getElementById("template-articles-error").innerHTML,
                    errMsgObj
                );
        }    
    }

    const ajax = new XMLHttpRequest();
    ajax.addEventListener("load", reqListener);
    ajax.addEventListener("error", () => {
        const errMsgObj = { errMessage: "Chyba siete pri mazaní článku." };
        document.getElementById(targetElm).innerHTML =
            Mustache.render(
                document.getElementById("template-articles-error").innerHTML,
                errMsgObj
            );
    });
    ajax.open("DELETE", url, true);
    ajax.send();
}

// Zobrazí kalkulačku klietky a napojí jej ovládacie prvky.
function renderCageCalculator(targetElm) {
    document.getElementById(targetElm).innerHTML =
        document.getElementById("template-cage-calculator").innerHTML;

    const form = document.getElementById("cageCalcForm");
    const resultBox = document.getElementById("cageCalcResult");
    const unitRadios = document.querySelectorAll('input[name="cageUnit"]');
    const unitLabels = document.querySelectorAll(".unit-label");
    const lengthInput = document.getElementById("cageLength");
    const widthInput = document.getElementById("cageWidth");
    const heightInput = document.getElementById("cageHeight");

    // Vráti zvolenú jednotku rozmerov (cm alebo palce).
    function getSelectedUnit() {
        const checked = document.querySelector('input[name="cageUnit"]:checked');
        return checked ? checked.value : "cm";
    }

    // Vypočíta objem klietky a zobrazí, koľko potkanov sa do nej zmestí.
    function calculateAndRender() {
        const length = parseInt(lengthInput.value, 10);
        const width = parseInt(widthInput.value, 10);
        const height = parseInt(heightInput.value, 10);
        const unit = getSelectedUnit();

        if (!(length > 0 && width > 0 && height > 0)) {
            resultBox.classList.add("hiddenElm");
            resultBox.innerHTML = "";
            return;
        }

        const cubicFeet = unit === "cm"
            ? (length * width * height) / Math.pow(30.48, 3)
            : (length * width * height) / 1728;

        const liters = cubicFeet * 28.3168;
        const maxRats = Math.floor(cubicFeet / 3);

        let alertClass = "alert-success";
        let verdictTitle = "";
        let verdictText = "";

        if (maxRats < 2) {
            alertClass = "alert-danger";
            verdictTitle = "Klietka je príliš malá";
            verdictText = `Objem <strong>${liters.toFixed(0)} litrov (${cubicFeet.toFixed(2)} ft³)</strong> nestačí ani pre minimálny pár potkanov (potrebných je aspoň <strong>170 l / 6 ft³</strong>). Takáto klietka je vhodná len ako prepravka alebo karanténna klietka.`;
        } else {
            verdictTitle = `Maximálna kapacita: ${maxRats} ${maxRats < 5 ? "potkany" : "potkanov"}`;
            verdictText = `Pri pravidle <strong>85 l (3 ft³)</strong> na jedného potkana sa do tejto klietky zmestí najviac <strong>${maxRats}</strong> jedincov.`;
        }

        resultBox.innerHTML = `
            <div class="alert ${alertClass} mb-0 shadow-sm" role="alert">
                <h3 class="h5 alert-heading mb-2">${verdictTitle}</h3>
                <p class="mb-2">
                    <strong>Objem klietky:</strong> ${liters.toFixed(0)} litrov (≈ ${cubicFeet.toFixed(2)} ft³)
                </p>
                <p class="mb-0 small">${verdictText}</p>
            </div>
        `;
        resultBox.classList.remove("hiddenElm");
    }

    unitRadios.forEach(radio => {
        radio.addEventListener("change", () => {
            const unit = getSelectedUnit();
            unitLabels.forEach(lbl => lbl.textContent = unit);
            lengthInput.placeholder = unit === "cm" ? "napr. 80" : "napr. 32";
            widthInput.placeholder = unit === "cm" ? "napr. 50" : "napr. 20";
            heightInput.placeholder = unit === "cm" ? "napr. 80" : "napr. 32";
            calculateAndRender();
        });
    });

    [lengthInput, widthInput, heightInput].forEach(input => {
        input.addEventListener("keydown", (event) => {
            if ([".", ",", "-", "+", "e", "E"].includes(event.key)) {
                event.preventDefault();
            }
        });

        input.addEventListener("input", () => {
            input.value = input.value.replace(/\D/g, "");
            calculateAndRender();
        });
    });

    form.onsubmit = (event) => {
        event.preventDefault();
        calculateAndRender();
    };
}