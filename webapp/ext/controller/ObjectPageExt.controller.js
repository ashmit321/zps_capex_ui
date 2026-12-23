sap.ui.define([
    "sap/m/MessageToast",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/model/Sorter",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/format/DateFormat",
    "sap/m/FlexItemData",
    "sap/m/Popover",
    "sap/m/Text"
], function (MessageToast, Filter, FilterOperator, Sorter, JSONModel, DateFormat, FlexItemData, Popover, Text) {
    'use strict';

    // Actions after which the process flow lanes change on the backend
    var rProcessFlowActions = /(^|\/)(submitForApproval|ApproveAR|RejectAR)(\?|$)/;
    var aLaneStates = ["Positive", "Negative", "Critical", "Planned", "Neutral", "PlannedNegative"];

    return {
        onInit:function(){
            this.getView().setModel(new JSONModel({ lanes: [], loaded: false }), "processFlow");
            this._iProcessFlowRequest = 0;

            // Desktop: let the process flow take its own full-width row in the header FlexBox.
            // Phone/tablet: FE renders header facets in a HeaderContainer carousel, so cap the
            // width to the screen and let the ProcessFlow scroll internally.
            var oBox = this.byId("processFlowHeaderBox");
            var oExtensionBox = oBox && oBox.getParent();
            if (oExtensionBox && oExtensionBox.getParent() && oExtensionBox.getParent().isA("sap.m.FlexBox")) {
                oExtensionBox.setLayoutData(new FlexItemData({ baseSize: "100%", minWidth: "0" }));
            } else if (oBox) {
                oBox.setWidth("calc(100vw - 5rem)");
            }

            // The FE V2 event is a plain object with a "context" attribute, not a UI5 Event
            this.extensionAPI.attachPageDataLoaded(function (oEvent) {
                this._loadProcessFlow(oEvent.context);
            }.bind(this));
            this.getOwnerComponent().getModel().attachRequestCompleted(this._onProcessFlowActionCompleted, this);
        },
        onExit: function () {
            var oModel = this.getOwnerComponent().getModel();
            if (oModel) {
                oModel.detachRequestCompleted(this._onProcessFlowActionCompleted, this);
            }
            if (this._oProcessFlowPopover) {
                this._oProcessFlowPopover.destroy();
            }
        },
        _onProcessFlowActionCompleted: function (oEvent) {
            if (oEvent.getParameter("success") && rProcessFlowActions.test(oEvent.getParameter("url") || "")) {
                this._loadProcessFlow(this.getView().getBindingContext());
            }
        },
        _loadProcessFlow: function (oContext) {
            var oPFModel = this.getView().getModel("processFlow");
            var iRequest = ++this._iProcessFlowRequest;
            if (!oContext) {
                oPFModel.setData({ lanes: [], loaded: true });
                return;
            }
            var that = this;
            this.getView().getModel().read(oContext.getPath() + "/to_ProcessFlow", {
                sorters: [new Sorter("LanePosition", false)],
                success: function (oData) {
                    if (iRequest !== that._iProcessFlowRequest) {
                        return; // a newer load has started meanwhile
                    }
                    // Backend positions can have gaps; ProcessFlow needs 0..n-1
                    var aLanes = (oData.results || []).map(function (oRow, iIndex) {
                        var oLane = Object.assign({}, oRow);
                        delete oLane.__metadata;
                        oLane.laneId = String(iIndex);
                        oLane.position = iIndex;
                        oLane.iconSrc = oRow.IconSrc;
                        oLane.text = oRow.LaneText;
                        oLane.state = [{ state: aLaneStates.indexOf(oRow.LaneState) >= 0 ? oRow.LaneState : "Neutral", value: 100 }];
                        oLane.details = that._getLaneDetails(oRow);
                        return oLane;
                    });
                    oPFModel.setData({ lanes: aLanes, loaded: true });
                },
                error: function () {
                    if (iRequest === that._iProcessFlowRequest) {
                        oPFModel.setData({ lanes: [], loaded: true });
                    }
                }
            });
        },
        _getLaneDetails: function (oRow) {
            var oBundle = this.getView().getModel("i18n").getResourceBundle();
            var oDateFormat = DateFormat.getDateInstance({ style: "medium", UTC: true });
            var oTimeFormat = DateFormat.getTimeInstance({ style: "short", UTC: true });
            var fnDateTime = function (oDate, oTime) {
                if (!oDate) {
                    return "";
                }
                var sText = oDateFormat.format(oDate);
                if (oTime && oTime.ms) {
                    sText += " " + oTimeFormat.format(new Date(oTime.ms));
                }
                return sText;
            };
            var fnUser = function (sName, sId) {
                return sName && sId && sName !== sId ? sName + " (" + sId + ")" : (sName || sId || "");
            };
            var aLines = [];

            if (oRow.StepType === "PROJECT") {
                aLines.push(oRow.ProjectId ? oBundle.getText("processFlowProject", [oRow.ProjectId]) : oBundle.getText("processFlowNotReached"));
                return aLines.join("\n");
            }
            if (oRow.StepType === "APPROVAL" && oRow.RoleId !== "INI" && (oRow.AssignedTo || oRow.AssignedToName)) {
                var sAssigned = oBundle.getText("processFlowAssignedTo", [fnUser(oRow.AssignedToName, oRow.AssignedTo)]);
                if (oRow.AssigneeCount > 1) {
                    sAssigned += " " + oBundle.getText("processFlowMoreAssignees", [oRow.AssigneeCount - 1]);
                }
                aLines.push(sAssigned);
            }
            switch (oRow.LaneState) {
                case "Positive":
                case "Negative":
                    var sWhen = fnDateTime(oRow.ActedDate, oRow.ActedTime);
                    var sBy = fnUser(oRow.ActedByName, oRow.ActedBy);
                    var sKey;
                    if (oRow.LaneState === "Negative") {
                        sKey = "processFlowRejectedBy";
                    } else if (oRow.StepType === "SUBMIT" || oRow.RoleId === "INI") {
                        sKey = "processFlowSubmittedBy";
                    } else if (oRow.StepType === "APPROVED") {
                        sKey = "processFlowCompletedOn";
                    } else {
                        sKey = "processFlowApprovedBy";
                    }
                    if (sKey === "processFlowCompletedOn") {
                        if (sWhen) {
                            aLines.push(oBundle.getText(sKey, [sWhen]));
                        }
                    } else if (sBy) {
                        aLines.push(oBundle.getText(sKey, [sBy, sWhen]).trim());
                    }
                    break;
                case "Critical":
                    aLines.push(oBundle.getText("processFlowPendingSince", [fnDateTime(oRow.SentDate, oRow.SentTime)]).trim());
                    break;
                case "Planned":
                    aLines.push(oBundle.getText("processFlowNotReached"));
                    break;
            }
            return aLines.join("\n");
        },
        onProcessFlowLanePress: function (oEvent) {
            var oLane = oEvent.getSource();
            var oContext = oLane.getBindingContext("processFlow");
            if (!oContext) {
                return;
            }
            if (!this._oProcessFlowPopover) {
                this._oProcessFlowPopover = new Popover({
                    placement: "Bottom",
                    contentWidth: "18rem",
                    content: [new Text({ text: "{processFlow>details}" }).addStyleClass("sapUiSmallMargin")]
                });
                this.getView().addDependent(this._oProcessFlowPopover);
            }
            this._oProcessFlowPopover.setTitle(oContext.getProperty("text"));
            this._oProcessFlowPopover.setBindingContext(oContext, "processFlow");
            this._oProcessFlowPopover.openBy(oLane);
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
