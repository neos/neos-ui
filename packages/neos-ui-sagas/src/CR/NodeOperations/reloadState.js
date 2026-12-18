import {takeLatest, put, select, call} from 'redux-saga/effects';
import {$get} from 'plow-js';
import backend from '@neos-project/neos-ui-backend-connector';

import {selectors, actions, actionTypes} from '@neos-project/neos-ui-redux-store';

//
// Reloads the page tree and replaces it in the store.
//
// Note that the page tree only contains document nodes. The content nodes of the currently
// rendered document are loaded separately and get merged into the store: by the content
// tree (up to the configured loading depth) and by the guest frame (all nodes of the
// rendered document, as soon as it finished loading).
//
// This is exposed as a plain generator, so that callers can sequence the reload with other steps,
// most importantly with the reload of the guest frame.
//
export function * reloadPageTree({configuration}, action = {}) {
    const {q} = backend.get();

    const currentSiteNodeContextPath = yield select($get('cr.nodes.siteNode'));
    const clipboardNodesContextPaths = yield select(selectors.CR.Nodes.clipboardNodesContextPathsSelector);
    const toggledNodes = yield select($get('ui.pageTree.toggled'));
    const siteNodeContextPath = $get('payload.siteNodeContextPath', action) || currentSiteNodeContextPath;
    const documentNodeContextPath = yield $get('payload.documentNodeContextPath', action) || select($get('cr.nodes.documentNode'));
    const {query: searchQuery, filterNodeType} = yield select(state => state?.ui?.pageTree);
    const effectiveFilterNodeType = filterNodeType || configuration.nodeTree.presets.default.baseNodeType;
    const isSearch = Boolean(filterNodeType || searchQuery);
    const merge = $get('payload.merge', action);

    //
    // Announcing the current document node triggers the loading of the content nodes of
    // that document. When the node state is merged afterward, nothing gets lost and the
    // content nodes can be loaded in parallel to the page tree. When the node state is
    // replaced, the content nodes have to be loaded *after* the replacement - otherwise
    // they would be overwritten by it.
    //
    if (merge) {
        yield put(actions.CR.Nodes.setDocumentNode(documentNodeContextPath, siteNodeContextPath));
    }

    yield put(actions.UI.PageTree.setAsLoading(currentSiteNodeContextPath));

    let nodes = [];
    if (isSearch) {
        nodes = yield q(siteNodeContextPath).search(searchQuery, effectiveFilterNodeType).getForTreeWithParents(effectiveFilterNodeType, 'PAGE_TREE');
    } else {
        nodes = yield q([siteNodeContextPath, documentNodeContextPath]).neosUiDefaultNodes(
            configuration.nodeTree.presets.default.baseNodeType,
            configuration.nodeTree.loadingDepth,
            toggledNodes,
            clipboardNodesContextPaths
        ).getForTree('PAGE_TREE');
    }

    const nodeMap = nodes.reduce((nodeMap, node) => {
        nodeMap[$get('contextPath', node)] = node;
        return nodeMap;
    }, {});
    yield put(actions.CR.Nodes.setState({
        siteNodeContextPath,
        documentNodeContextPath,
        nodes: nodeMap,
        merge
    }));

    if (!merge) {
        yield put(actions.CR.Nodes.setDocumentNode(documentNodeContextPath, siteNodeContextPath));
    }

    yield put(actions.UI.PageTree.setAsLoaded(currentSiteNodeContextPath));
}

export default function * watchReloadState({configuration}) {
    yield takeLatest(actionTypes.CR.Nodes.RELOAD_STATE, function * reloadState(action) {
        yield call(reloadPageTree, {configuration}, action);
    });
}
