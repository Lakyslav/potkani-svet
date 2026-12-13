const STORAGE_KEY = "potkaniSvetComments";
import { fillAuthorFields } from "./googleAuth.js";

export default class OpinionsHandler {

    constructor(opinionsFormElmId, opinionsListElmId) {
        this.opinionsFrmElm = document.getElementById(opinionsFormElmId);
        this.opinionsElm    = document.getElementById(opinionsListElmId);

        this.opinions = [];

        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            try {
                const parsed = JSON.parse(raw);
                this.opinions = Array.isArray(parsed) ? parsed : [];
            } catch (e) {
                console.error("Chyba pri parsovaní localStorage:", e);
            }
        }
    }

    init() {
        if (this.opinionsElm) {
            this.opinionsElm.innerHTML = this.opinionArray2html(this.opinions);
        }
        if (this.opinionsFrmElm) {
            this.opinionsFrmElm.addEventListener("submit", event => this.processOpnFrmData(event));
        }
    }

    processOpnFrmData(event) {
        event.preventDefault();

        const name      = document.getElementById("fname").value.trim();
        const email     = document.getElementById("femail").value.trim();
        const imageUrl  = document.getElementById("furl").value.trim();
        const agreement = document.getElementById("fagree").checked;
        const comment   = document.getElementById("fopinion").value.trim();
        const keywords  = document.getElementById("fkeywords").value.trim();

        let rating = "";
        for (const elm of document.getElementsByName("rate")) {
            if (elm.checked) {
                rating = elm.value;
                break;
            }
        }

        const newOpinion = {
            name:      name,
            email:     email,
            imageUrl:  imageUrl,
            rating:    rating,
            agreement: agreement,
            comment:   comment,
            keywords:  keywords,
            created:   new Date().toISOString()
        };

        this.opinions.push(newOpinion);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.opinions));    

        if (this.opinionsElm) {
            this.opinionsElm.innerHTML += this.opinion2html(newOpinion);
        }

        this.opinionsFrmElm.reset();
        fillAuthorFields();
    }

    opinion2html(opinion) {
        const date = new Date(opinion.created).toLocaleDateString("sk-SK");

        return `
            <div class="opinion-card">
                <h5>${opinion.name}</h5>
                <small>${date}${opinion.rating ? " • Hodnotenie: " + opinion.rating : ""}</small>
                ${opinion.imageUrl
                    ? `<img src="${opinion.imageUrl}" alt="Obrázok k príspevku od ${opinion.name}" class="d-block my-2 opinion-img">`
                    : ""}
                <p>${opinion.comment}</p>
                ${opinion.keywords
                    ? `<p><strong>Kľúčové slová:</strong> ${opinion.keywords}</p>`
                    : ""}
                <p>${opinion.agreement ? "Vrátim sa na túto stránku." : "Nevrátim sa na túto stránku."}</p>
            </div>`;
    }

    opinionArray2html(sourceData) {
        return sourceData.reduce(
            (htmlWithOpinions, opn) => htmlWithOpinions + this.opinion2html(opn),
            ""
        );
    }
}