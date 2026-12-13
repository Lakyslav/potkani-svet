import OpinionsHandler from "./opinionsHandler.js";
import Mustache from "./mustache.js";

let opinionsNewestFirst = false;

export default class OpinionsHandlerMustache extends OpinionsHandler {

    constructor(opinionsFormElmId, opinionsListElmId, templateElmId) {
        super(opinionsFormElmId, opinionsListElmId);
        this.mustacheTemplate = document.getElementById(templateElmId).innerHTML;
    }

    init() {
        super.init();
        this.bindSortButton();    
    }

    bindSortButton() {
        const btSort = document.getElementById("btSortOpinions");
        if (btSort) {
            btSort.onclick = () => {
                opinionsNewestFirst = !opinionsNewestFirst;
                if (this.opinionsElm) {
                    this.opinionsElm.innerHTML = this.opinionArray2html(this.opinions);
                    this.bindSortButton();
                }
            };
        }
    }

    opinionArray2html(sourceData) {
        const orderedData = opinionsNewestFirst ? [...sourceData].reverse() : sourceData;
        const view = {
            newestFirst: opinionsNewestFirst,
            opinions: orderedData.map(opinion => ({
                name:        opinion.name,
                comment:     opinion.comment,
                imageUrl:    opinion.imageUrl,
                rating:      opinion.rating,
                keywords:    opinion.keywords,
                createdDate: new Date(opinion.created).toLocaleDateString("sk-SK"),
                willReturnText: opinion.agreement
                    ? "Vrátim sa na túto stránku."
                    : "Nevrátim sa na túto stránku."
            }))
        };

        return Mustache.render(this.mustacheTemplate, view);
    }

    processOpnFrmData(event) {
        super.processOpnFrmData(event);
        window.location.hash = "#opinions";
    }
}