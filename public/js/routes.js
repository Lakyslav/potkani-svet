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
        getTemplate: (targetElm) => {
            document.getElementById(targetElm).innerHTML =
                document.getElementById("template-addOpinion").innerHTML;
            new OpinionsHandlerMustache("opinionForm", null, "template-opinions").init();
        }
    },
    {
        hash: "opinions",
        target: "router-view",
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


function fetchAndDisplayArticles(targetElm, offsetFromHash, totalCountFromHash) {
    const logicalOffset = Number(offsetFromHash) || 0;
    const knownTotal = Number(totalCountFromHash) || 0;

    function updateSortButtonText() {
        const btnSort = document.getElementById("btnSortArticles");
        if (btnSort) {
            btnSort.innerHTML = sortArticlesNewestFirst
                ? '<i class="bi bi-sort-down"></i> Najnovšie najprv'
                : '<i class="bi bi-sort-up"></i> Najstaršie najprv';
        }
    }

    function bindControls() {
        const chkOnlyMine = document.getElementById("chkOnlyMyArticles");
        if (chkOnlyMine) {
            chkOnlyMine.onchange = () => {
                onlyMyArticles = chkOnlyMine.checked;
                if (window.location.hash === "#articles") {
                    fetchAndDisplayArticles(targetElm, 0, 0);
                } else {
                    window.location.hash = "#articles";
                }
            };
        }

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
    }

    function showError(msg) {
        document.getElementById(targetElm).innerHTML =
            Mustache.render(
                document.getElementById("template-articles-error").innerHTML,
                { errMessage: msg }
            );
    }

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

                responseJSON.onlyMyArticles = onlyMyArticles;
                responseJSON.hasPrevious = logicalOffset > 0;
                responseJSON.hasNext = logicalOffset + articlesPerPage < actualTotal;
                responseJSON.previousLink = `#articles/${Math.max(0, logicalOffset - articlesPerPage)}/${actualTotal}`;
                responseJSON.nextLink = `#articles/${logicalOffset + articlesPerPage}/${actualTotal}`;

                const articles = responseJSON.articles;

                if (articles.length === 0) {
                    document.getElementById(targetElm).innerHTML =
                        Mustache.render(
                            document.getElementById("template-articles").innerHTML,
                            responseJSON
                        );
                    bindControls();
                    return;
                }

                let loadedCount = 0;

                articles.forEach((article) => {
                    const detailAjax = new XMLHttpRequest();
                    detailAjax.addEventListener("load", function () {
                        if (this.status == 200) {
                            const detailJSON = JSON.parse(this.responseText);
                            article.content = detailJSON.content;
                        } else {
                            article.content = "<em>Obsah článku sa nepodarilo načítať.</em>";
                        }

                        loadedCount++;
                        if (loadedCount === articles.length) {
                            document.getElementById(targetElm).innerHTML =
                                Mustache.render(
                                    document.getElementById("template-articles").innerHTML,
                                    responseJSON
                                );
                            bindControls();
                        }
                    });
                    detailAjax.open("GET", `${urlBase}/article/${article.id}`, true);
                    detailAjax.send();
                });
            } else {
                showError(this.responseText);
            }
        });
        ajax.open("GET", url, true);
        ajax.send();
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

function loadComments(commentsElm, artId, artOffset, artTotalCount, commentOffsetFromHash, commentTotalCountFromHash) {
    const logicalOffset = Number(commentOffsetFromHash) || 0;
    const knownTotal = Number(commentTotalCountFromHash) || 0;

    function showError(msg) {
        document.getElementById(commentsElm).innerHTML =
            Mustache.render(
                document.getElementById("template-articles-error").innerHTML,
                { errMessage: msg }
            );
    }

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

function initComments(commentsElm, artId, artOffset, artTotalCount, commentOffsetFromHash, commentTotalCountFromHash) {
    const safeArtOffset = artOffset ?? 0;
    const safeArtTotal = artTotalCount ?? 0;

    const commentForm = document.getElementById("commentForm");
    const btAddComment = document.getElementById("btAddComment");
    const btCancelComment = document.getElementById("btCancelComment");
    const btSortComments = document.getElementById("btSortComments");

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

function editArticle(targetElm, artIdFromHash, offsetFromHash, totalCountFromHash) {
    fetchAndProcessArticle(...arguments,true);
}     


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


function deleteArticle(targetElm, artIdFromHash, offsetFromHash, totalCountFromHash) {
    const url = `${urlBase}/article/${artIdFromHash}`;

    if (!window.confirm("Naozaj chcete vymazať tento článok?")) {
        window.location.hash = `#article/${artIdFromHash}/${offsetFromHash}/${totalCountFromHash}`;
        return;
    }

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

    function getSelectedUnit() {
        const checked = document.querySelector('input[name="cageUnit"]:checked');
        return checked ? checked.value : "cm";
    }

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