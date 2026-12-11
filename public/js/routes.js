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
    }
];

const urlBase = "https://wt.kpi.fei.tuke.sk/api";
const articlesPerPage = 20;
const commentsPerPage = 10;

function fetchAndDisplayArticles(targetElm, offsetFromHash, totalCountFromHash) {
    const offset = Number(offsetFromHash);
    const totalCount = Number(totalCountFromHash);

    let urlQuery = "";
    // Len moje
    if (offset && totalCount) {
        urlQuery = `?tag=${BLOG_TAG}&offset=${offset}&max=${articlesPerPage}`;
    } else {
        urlQuery = `?tag=${BLOG_TAG}&max=${articlesPerPage}`;
    }
    // Všetky
    /*if (offset && totalCount) {
        urlQuery = `?offset=${offset}&max=${articlesPerPage}`;
    } else {
        urlQuery = `?max=${articlesPerPage}`;
    }*/


    const url = `${urlBase}/article${urlQuery}`;

    function showError(msg) {
        document.getElementById(targetElm).innerHTML =
            Mustache.render(
                document.getElementById("template-articles-error").innerHTML,
                { errMessage: msg }
            );
    }

    function reqListener() {
        if (this.status == 200) {
            const responseJSON = JSON.parse(this.responseText);
            addArtDetailLink2ResponseJson(responseJSON);

            const meta = responseJSON.meta;
            const currentOffset = Number(meta.offset);
            const total = Number(meta.totalCount);

            responseJSON.hasPrevious = currentOffset > 0;
            responseJSON.hasNext = currentOffset + articlesPerPage < total;
            responseJSON.previousLink = `#articles/${Math.max(0, currentOffset - articlesPerPage)}/${total}`;
            responseJSON.nextLink = `#articles/${currentOffset + articlesPerPage}/${total}`;

            const articles = responseJSON.articles;

            // Ak sa nenašli žiadne články, vykreslíme hneď prázdny zoznam
            if (articles.length === 0) {
                document.getElementById(targetElm).innerHTML =
                    Mustache.render(
                        document.getElementById("template-articles").innerHTML,
                        responseJSON
                    );
                return;
            }

            // Pre každý článok dotiahneme jeho telo (content) cez samostatný GET request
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
                    }
                });
                detailAjax.open("GET", `${urlBase}/article/${article.id}`, true);
                detailAjax.send();
            });
        } else {
            showError(this.responseText);
        }
    }

    const ajax = new XMLHttpRequest();
    ajax.addEventListener("load", reqListener);
    ajax.open("GET", url, true);
    ajax.send();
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