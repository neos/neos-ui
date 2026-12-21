import {call, takeEvery, select} from 'redux-saga/effects';
import {actionTypes} from '@neos-project/neos-ui-redux-store';

export function * reflectChangeInAddressBar() {
    const state = yield select();
    const queryParameters = new URLSearchParams();

    //
    // The address of the node that is currently being edited: either the document node or the
    // focused content element. It is resolved on the server, so it may point to any node.
    //
    const focusedContextPath = state?.cr?.nodes?.focused?.contextPaths?.[0];
    const node = focusedContextPath || state?.cr?.nodes?.documentNode;
    if (node) {
        queryParameters.set('node', node);
    }

    const queryString = queryParameters.toString();

    yield call(
        [history, history.replaceState],
        {},
        '',
        queryString ? `?${queryString}` : window.location.pathname
    );
}

export function * watchContentURIChange() {
    yield takeEvery(actionTypes.CR.Nodes.SET_DOCUMENT_NODE, reflectChangeInAddressBar);
    yield takeEvery(actionTypes.CR.Nodes.FOCUS, reflectChangeInAddressBar);
    yield takeEvery(actionTypes.CR.Nodes.UNFOCUS, reflectChangeInAddressBar);
}
