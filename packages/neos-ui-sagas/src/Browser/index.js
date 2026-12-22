import {eventChannel} from 'redux-saga';
import {call, take, takeEvery, select} from 'redux-saga/effects';
import {actionTypes} from '@neos-project/neos-ui-redux-store';

/**
 * Extracts the node identifier from a node context path.
 *
 * The identifier is stable across dimensions and workspaces, while the context path is not.
 * Comparing identifiers instead of context paths is what makes a dimension change a change of
 * the very same document and not a new one.
 */
export const identifierFromContextPath = contextPath => {
    if (typeof contextPath !== 'string') {
        return null;
    }
    try {
        return JSON.parse(contextPath).aggregateId ?? null;
    } catch (error) {
        return null;
    }
};

/**
 * Writes the document that is currently displayed into the address bar, replacing the
 * current entry of the browser history.
 */
export function * reflectChangeInAddressBar(action) {
    yield call([history, history.replaceState], {}, '', `?node=${encodeURIComponent(action.payload.documentNode)}`);
}

/**
 * Writes the document that is currently displayed into the address bar, adding a new entry
 * to the browser history so that the user can navigate back to it.
 */
export function * addDocumentToHistory(action) {
    yield call([history, history.pushState], {}, '', `?node=${encodeURIComponent(action.payload.documentNode)}`);
}

export function * watchContentURIChange() {
    //
    // The identifier of the document that is currently displayed. It is the baseline to detect
    // whether a document change happened, which is the only case that adds an entry to the
    // browser history.
    //
    let currentDocumentIdentifier = identifierFromContextPath(
        yield select(state => state?.cr?.nodes?.documentNode)
    );

    yield takeEvery(actionTypes.CR.Nodes.SET_DOCUMENT_NODE, function * (action) {
        const documentIdentifier = identifierFromContextPath(action.payload.documentNode);
        const documentChanged = currentDocumentIdentifier !== null
            && documentIdentifier !== null
            && documentIdentifier !== currentDocumentIdentifier;
        currentDocumentIdentifier = documentIdentifier ?? currentDocumentIdentifier;

        if (documentChanged) {
            yield call(addDocumentToHistory, action);
        } else {
            yield call(reflectChangeInAddressBar, action);
        }
    });
}

/**
 * Creates a channel that emits whenever the user navigates through the browser history.
 */
export const createHistoryNavigationChannel = () => eventChannel(emit => {
    const handlePopState = () => emit('popstate');

    window.addEventListener('popstate', handlePopState);

    return () => window.removeEventListener('popstate', handlePopState);
});

export const reloadPage = () => window.location.reload();

/**
 * Reloads the ui when the user navigates through the browser history.
 *
 * The browser already moved the address bar to the previous entry, so the page is simply
 * reloaded: the document the entry points to is then resolved by the server.
 */
export function * watchHistoryNavigation({reload = reloadPage} = {}) {
    const channel = yield call(createHistoryNavigationChannel);

    try {
        while (true) {
            yield take(channel);
            yield call(reload);
        }
    } finally {
        channel.close();
    }
}
