import {eventChannel} from 'redux-saga';
import {testSaga, expectSaga} from 'redux-saga-test-plan';
import * as matchers from 'redux-saga-test-plan/matchers';
import {
    watchContentURIChange,
    watchHistoryNavigation,
    reflectChangeInAddressBar,
    addDocumentToHistory,
    createHistoryNavigationChannel
} from './index.js';

const SET_DOCUMENT_NODE = '@neos/neos-ui/CR/Nodes/SET_DOCUMENT_NODE';

const contextPathFor = (aggregateId, workspaceName = 'user-jane-doe', dimensionSpacePoint = {language: 'en_US'}) => JSON.stringify({
    contentRepositoryId: 'default',
    workspaceName,
    dimensionSpacePoint,
    aggregateId
});

describe('watchContentURIChange()', () => {
    it('should be a generator function.', () => {
        expect(typeof watchContentURIChange).toBe('function');
        expect(typeof watchContentURIChange().next).toBe('function');
    });

    it('should not throw an error when running the saga.', () => {
        // ToDo: Currently snapshot testing with takeEvery / takeLatest does not seem to work, investigate.
        expect(() => testSaga(watchContentURIChange).next().next().next().isDone()).not.toThrow();
    });
});

describe('reflectChangeInAddressBar()', () => {
    let replaceState;

    beforeEach(() => {
        replaceState = jest.spyOn(history, 'replaceState').mockImplementation(jest.fn(() => Promise.resolve()));
    });

    afterEach(() => {
        replaceState.mockRestore();
    });

    it('should be a generator function.', () => {
        expect(typeof reflectChangeInAddressBar).toBe('function');
        expect(typeof reflectChangeInAddressBar().next).toBe('function');
    });

    it('should call the history.replaceState method with the actions payload "contextPath" property.', async () => {
        const result = await expectSaga(reflectChangeInAddressBar, {type: 'DATA', payload: {documentNode: 'fooContextPath'}}).run();

        expect(result.toJSON()).toMatchSnapshot();
    });
});

describe('addDocumentToHistory()', () => {
    let pushState;

    beforeEach(() => {
        pushState = jest.spyOn(history, 'pushState').mockImplementation(jest.fn(() => Promise.resolve()));
    });

    afterEach(() => {
        pushState.mockRestore();
    });

    it('should be a generator function.', () => {
        expect(typeof addDocumentToHistory).toBe('function');
        expect(typeof addDocumentToHistory().next).toBe('function');
    });

    it('should add the document to the browser history.', async () => {
        await expectSaga(addDocumentToHistory, {type: 'DATA', payload: {documentNode: 'fooContextPath'}}).run();

        expect(pushState).toHaveBeenCalledWith({}, '', '?node=fooContextPath');
    });
});

describe('watchContentURIChange() history entries', () => {
    let replaceState;
    let pushState;

    beforeEach(() => {
        replaceState = jest.spyOn(history, 'replaceState').mockImplementation(jest.fn(() => Promise.resolve()));
        pushState = jest.spyOn(history, 'pushState').mockImplementation(jest.fn(() => Promise.resolve()));
    });

    afterEach(() => {
        replaceState.mockRestore();
        pushState.mockRestore();
    });

    const stateWith = documentNode => ({
        cr: {
            nodes: {
                documentNode,
                focused: {contextPaths: [], fusionPath: null},
                byContextPath: {}
            }
        }
    });

    it('should add a history entry when another document is opened.', async () => {
        await expectSaga(watchContentURIChange)
            .withState(stateWith(contextPathFor('document-one')))
            .dispatch({
                type: SET_DOCUMENT_NODE,
                payload: {documentNode: contextPathFor('document-two')}
            })
            .silentRun(50);

        expect(pushState).toHaveBeenCalled();
        expect(replaceState).not.toHaveBeenCalled();
    });

    it('should not add a history entry when the same document is set again.', async () => {
        await expectSaga(watchContentURIChange)
            .withState(stateWith(contextPathFor('document-one')))
            .dispatch({
                type: SET_DOCUMENT_NODE,
                payload: {documentNode: contextPathFor('document-one')}
            })
            .silentRun(50);

        expect(pushState).not.toHaveBeenCalled();
        expect(replaceState).toHaveBeenCalled();
    });

    it('should not add a history entry when the dimension of the document changes.', async () => {
        await expectSaga(watchContentURIChange)
            .withState(stateWith(contextPathFor('document-one')))
            .dispatch({
                type: SET_DOCUMENT_NODE,
                payload: {documentNode: contextPathFor('document-one', 'user-jane-doe', {language: 'de_DE'})}
            })
            .silentRun(50);

        expect(pushState).not.toHaveBeenCalled();
        expect(replaceState).toHaveBeenCalled();
    });
});

describe('watchHistoryNavigation()', () => {
    it('should be a generator function.', () => {
        expect(typeof watchHistoryNavigation).toBe('function');
        expect(typeof watchHistoryNavigation().next).toBe('function');
    });

    it('should reload the page when the user navigates through the browser history.', async () => {
        const reload = jest.fn();
        const channel = eventChannel(emit => {
            // The event has to be emitted asynchronously, as the saga subscribes to the
            // channel only after it has been created.
            setTimeout(() => emit('popstate'), 0);

            return () => {};
        });

        await expectSaga(watchHistoryNavigation, {reload})
            .provide([[matchers.call.fn(createHistoryNavigationChannel), channel]])
            .silentRun(50);

        expect(reload).toHaveBeenCalled();
    });
});
