sap.ui.define([
    "sap/m/MessageToast",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator"
], function (MessageToast, Filter, FilterOperator) {
    'use strict';

    return {
        onInit:function(){
        },
        onAfterRendering: function () {
            var oView = this.getView();
            var List = oView.byId("commentListId");
            var oModel = this.getView().getModel();
            this.extensionAPI.attachPageDataLoaded(function(E){
                var uuid = oModel.getData(oView.getBindingContext().getPath()).ar_uuid;
                var oFilter = new Filter("ArUuid", FilterOperator.EQ, uuid);
                var oBinding = List.getBinding("items");
                // 4. Apply the filter (passing an array of filters)
                oBinding.filter([oFilter]);

            });
        },
        onPost: function (oEvent) {
            var oModel = this.getView().getModel();
            var oView = this.getView();
            var uuid = oModel.getData(this.getView().getBindingContext().getPath()).ar_uuid;
            var jsonData = {
                "ArUuid": uuid,
                "Comments": oEvent.getParameter("value")
            }
            oModel.create("/Comments", jsonData, {
                success: function (data, response) {
                    sap.m.MessageToast.show("Comment Added Successfully");
                    var List = oView.byId("commentListId");
                    if (List) {
                        List.getBinding("items").refresh(true);
                    }
                },
                error: function (error) {
                    sap.m.MessageBox.error("Error: " + JSON.parse(error.responseText).error.message.value);
                }
            });
        },
        onDeletePressed:function(oEvent){
            var sPath = oEvent.getSource().getBindingContext().getPath();
            var oModel = this.getView().getModel();
            var oView = this.getView();
            oModel.remove(sPath,{
                success:function(oData){
                    var List = oView.byId("commentListId");
                    MessageToast.show("Comment Deleted Successfully");
                     if (List) {
                        List.getBinding("items").refresh(true);
                    }
                },
                error:function(){

                }
            });
        }
    }
});
