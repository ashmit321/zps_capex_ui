sap.ui.define([
    "sap/m/MessageToast",
    "sap/ui/model/Filter",
    'sap/ui/core/BusyIndicator',
    "sap/m/PDFViewer",
    "sap/base/security/URLListValidator",
    "sap/m/MessageBox"
], function (MessageToast, Filter, BusyIndicator, PDFViewer, URLListValidator, MessageBox) {
    'use strict';

    return {
        onInit: function () {
            // PDFViewer validates its source against the URL allowlist; blob: is not allowed by default
            URLListValidator.add("blob");
            this._pdfViewer = new PDFViewer({
                isTrustedSource: true
            });
            this.getView().addDependent(this._pdfViewer);
        },
        onPrintAR: function (oEvent) {
            var oModel = this.getView().getModel();
            const aCtx = this.extensionAPI.getSelectedContexts();
            const aArs = aCtx.map(c => c.getProperty("ArNumber")).filter(Boolean); // skip unsaved drafts
            const aFilters = [new Filter({ filters: aArs.map(a => new Filter("ArNumber", "EQ", a)), and: false })];
            BusyIndicator.show();
            var that = this;
            oModel.read("/ARPrintPdf", {
                filters: aFilters, success: oData => {
                    const b64 = oData.results[0].PdfBase64;
                    const blob = new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "application/pdf" });
                    BusyIndicator.hide();
                    //window.open(URL.createObjectURL(blob));   // or sap.m.PDFViewer
                    if (that._pdfUrl) {
                        URL.revokeObjectURL(that._pdfUrl);
                    }
                    that._pdfUrl = URL.createObjectURL(blob);
                    that._pdfViewer.setSource(that._pdfUrl);
                    //this._pdfViewer.setTitle("My Custom Title");
                    that._pdfViewer.open();
                },
                error: oError => {
                    BusyIndicator.hide();
                    var sMessage = oError && oError.message || "Failed to generate the AR print PDF.";
                    try {
                        // OData V2 error payload: { error: { message: { value } } }
                        var oBody = JSON.parse(oError.responseText);
                        if (oBody.error && oBody.error.message && oBody.error.message.value) {
                            sMessage = oBody.error.message.value;
                        }
                    } catch (e) {
                        // responseText is not JSON (e.g. XML or HTML); keep the generic message
                    }
                    MessageBox.error(sMessage, {
                        title: "Print Error",
                        details: oError && oError.statusCode ? "HTTP " + oError.statusCode + " " + (oError.statusText || "") : undefined
                    });
                }
            });
        }
    }
});
