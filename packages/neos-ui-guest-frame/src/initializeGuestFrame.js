import {put, select, takeEvery} from 'redux-saga/effects';

import {actions, actionTypes, selectors} from '@neos-project/neos-ui-redux-store';

import initializeContentDomNode from './initializeContentDomNode';
import registerContentNodeInteractionHandlers from './registerContentNodeInteractionHandlers';
import {
    dispatchCustomEvent,
    findAllNodesInGuestFrame,
    findAllPropertiesInGuestFrameGroupedByContextPath,
    findInGuestFrame,
    findNodeInGuestFrame,
    getGuestFrameDocument,
    getGuestFrameWindow
} from './dom';

import style from './style.module.css';
import {SelectionModeTypes} from '@neos-project/neos-ts-interfaces';
import backend from '@neos-project/neos-ui-backend-connector';
import {getConfiguration} from '@neos-project/neos-ui-configuration';

export default ({globalRegistry, store}) => function * initializeGuestFrame() {
    const nodeTypesRegistry = globalRegistry.get('@neos-project/neos-ui-contentrepository');
    const inlineEditorRegistry = globalRegistry.get('inlineEditors');
    const guestFrameWindow = getGuestFrameWindow();
    const documentInformation = Object.assign({}, guestFrameWindow['@Neos.Neos.Ui:DocumentInformation']);

    // The user may have navigated by clicking an inline link - that's why we need to update the contentCanvas URL to be in sync with the shown content.
    // We need to set the src to the actual src of the iframe, and not retrive it from documentInformation, as it may differ, e.g. contain additional arguments.
    yield put(actions.UI.ContentCanvas.setSrc(guestFrameWindow.document.location.href));

    // If we have no document information, guest frame initialization ends here
    if (Object.entries(documentInformation).length === 0) {
        return;
    }

    // If we don't have access to the document due to a NodeTreePrivilege, the serialized document
    // information is going to be null. In that case, we stop initializing the guest frame.
    if (documentInformation.metaData.documentNodeSerialization === null) {
        return;
    }

    // Load all nodedata for nodes in the guest frame and filter duplicates
    const {q} = yield backend.get();
    const nodeContextPathsInGuestFrame = findAllNodesInGuestFrame().map(node => node.getAttribute('data-__neos-node-contextpath'));

    // Filter nodes that are already present in the redux store and duplicates
    const nodesByContextPath = store.getState().cr.nodes.byContextPath;
    const notFullyLoadedNodeContextPaths = [...new Set(nodeContextPathsInGuestFrame)].filter((contextPath) => {
        const node = nodesByContextPath[contextPath];
        const nodeIsLoaded = node !== undefined && node.isFullyLoaded;
        return !nodeIsLoaded;
    });

    // Load remaining list of not fully loaded nodes from the backend if there are any
    const fullyLoadedNodesFromContent = notFullyLoadedNodeContextPaths.length > 0 ? (yield q(notFullyLoadedNodeContextPaths).get()).reduce((nodes, node) => {
        nodes[node.contextPath] = node;
        return nodes;
    }, {}) : {};

    const nodes = Object.assign(
        {},
        fullyLoadedNodesFromContent,
        {
            [documentInformation.metaData.documentNode]: documentInformation.metaData.documentNodeSerialization
        }
    );

    // Merge new nodes into the store
    yield put(actions.CR.Nodes.merge(nodes));

    // Focus the content element that was requested via the "node" parameter
    const focusTarget = yield select(selectors.UI.ContentCanvas.focusTarget);
    if (focusTarget?.contextPath) {
        yield put(actions.UI.ContentCanvas.setFocusTarget(null));

        const focusedNode = yield select(selectors.CR.Nodes.makeGetNodeByContextPathSelector(focusTarget.contextPath));
        if (!focusedNode?.isFullyLoaded) {
            // The element is not rendered on the page, so its properties have to be loaded explicitly
            try {
                const [loadedNode] = yield q([focusTarget.contextPath]).get();
                if (loadedNode) {
                    yield put(actions.CR.Nodes.merge({[focusTarget.contextPath]: loadedNode}));
                }
            } catch (error) {
                console.error(`Could not load the content element "${focusTarget.contextPath}": ${error}`);
            }
        }

        yield put(actions.CR.Nodes.focus(focusTarget.contextPath, null));

        if (findNodeInGuestFrame(focusTarget.contextPath)) {
            yield put(actions.UI.ContentCanvas.requestScrollIntoView(true));
        }
    }

    const state = store.getState();

    // Set the current document node to the one that is rendered in the guest frame which might be different from the one that is currently selected in the page tree
    const currentDocumentNodeContextPath = yield select(
        state => state?.cr?.nodes?.documentNode
    );
    if (currentDocumentNodeContextPath !== documentInformation.metaData.documentNode) {
        yield put(actions.CR.Nodes.setDocumentNode(documentInformation.metaData.documentNode, documentInformation.metaData.siteNode));
    }
    yield put(actions.UI.ContentCanvas.setPreviewUrl(documentInformation.metaData.previewUrl));
    yield put(actions.CR.ContentDimensions.setActive(documentInformation.metaData.contentDimensions.active));
    // The user may have navigated by clicking an inline link - that's why we need to update the contentCanvas URL to be in sync with the shown content.
    // We need to set the src to the actual src of the iframe, and not retrieve it from documentInformation, as it may differ, e.g. contain additional arguments.
    yield put(actions.UI.ContentCanvas.setSrc(guestFrameWindow.document.location.href));

    const editPreviewMode = state?.ui?.editPreviewMode;
    const editPreviewModes = getConfiguration(configuration => configuration.editPreviewModes);
    const isWorkspaceReadOnly = selectors.CR.Workspaces.isWorkspaceReadOnlySelector(state);
    const currentEditMode = editPreviewModes[editPreviewMode];
    if (!currentEditMode || !currentEditMode.isEditingMode || isWorkspaceReadOnly) {
        return;
    }

    // Register mouse / touch / keyboard interaction event listeners and handlers
    registerContentNodeInteractionHandlers({store, guestFrameDocument: getGuestFrameDocument()});

    // Initialize all nodes found in the guest frame
    const nodesToInitialize = findAllNodesInGuestFrame();
    const propertiesByContextPath = findAllPropertiesInGuestFrameGroupedByContextPath();
    const currentNodesByContextPath = store.getState().cr.nodes.byContextPath;
    const initializeCurrentNode = initializeContentDomNode({
        store,
        globalRegistry,
        nodeTypesRegistry,
        inlineEditorRegistry
    });
    const nodeInitializationContext = {nodes: currentNodesByContextPath, propertiesByContextPath};

    nodesToInitialize.forEach(node => {
        // Only if guest frame document did not change in the meantime, we continue initializing the node
        if (getGuestFrameDocument() === node.ownerDocument) {
            initializeCurrentNode(node, nodeInitializationContext);
        }
    });

    // When the contentCanvas is reloaded (e.g. from the inspector change) and focused style to it
    const focusedNode = yield select(selectors.CR.Nodes.focusedNodePathSelector);
    const focusedNodeElement = findNodeInGuestFrame(focusedNode);
    if (focusedNodeElement) {
        markElementAsFocused(focusedNodeElement);
        // Request to scroll focused node into view
        yield put(actions.UI.ContentCanvas.requestScrollIntoView(true));
    }

    yield takeEvery(actionTypes.CR.Nodes.FOCUS, function * (action) {
        // Don't focus node in contentcanvas when multiselecting
        if (action.payload.selectionMode !== SelectionModeTypes.SINGLE_SELECT) {
            return;
        }
        const oldNode = findInGuestFrame(`.${style['markActiveNodeAsFocused--focusedNode']}`);

        if (oldNode) {
            unmarkElementAsFocused(oldNode);
        }

        const {contextPath, fusionPath} = action.payload;

        if (contextPath) {
            const nodeElement = findNodeInGuestFrame(contextPath, fusionPath);

            if (nodeElement) {
                markElementAsFocused(nodeElement);

                const getNodeByContextPathSelector = selectors.CR.Nodes.makeGetNodeByContextPathSelector(contextPath);
                const node = yield select(getNodeByContextPathSelector);
                dispatchCustomEvent('Neos.NodeSelected', 'Node was selected.', {
                    element: nodeElement,
                    node
                });
            }
        }
    });

    yield takeEvery(actionTypes.CR.Nodes.UNFOCUS, () => {
        const node = findInGuestFrame(`.${style['markActiveNodeAsFocused--focusedNode']}`);

        if (node) {
            unmarkElementAsFocused(node);
        }
    });
};

function markElementAsFocused(nodeElement) {
    if (nodeElement.ckeditorInstance) {
        // Special case: Neos shares a dom element with a ck-editor root (the propertyDomNode).
        // Direct dom manipulations are lost and reset by ckeditor on de-focussing (clicking into the host)
        /** @type {import('@ckeditor/ckeditor5-core').Editor} */
        const editor = nodeElement.ckeditorInstance;
        editor.editing.view.change(writer => {
            writer.addClass(style['markActiveNodeAsFocused--focusedNode'], editor.editing.view.document.getRoot());
        });
    } else {
        nodeElement.classList.add(style['markActiveNodeAsFocused--focusedNode']);
    }
}

function unmarkElementAsFocused(nodeElement) {
    if (nodeElement.ckeditorInstance) {
        // Special case: Neos shares a dom element with a ck-editor root (the propertyDomNode).
        // Direct dom manipulations are lost and reset by ckeditor on de-focussing (clicking into the host)
        /** @type {import('@ckeditor/ckeditor5-core').Editor} */
        const editor = nodeElement.ckeditorInstance;
        editor.editing.view.change(writer => {
            writer.removeClass(style['markActiveNodeAsFocused--focusedNode'], editor.editing.view.document.getRoot());
        });
    } else {
        nodeElement.classList.remove(style['markActiveNodeAsFocused--focusedNode']);
    }
}
