import {createStore, applyMiddleware} from 'redux';
import createSagaMiddleware from 'redux-saga';

import {reducer, actions} from '@neos-project/neos-ui-redux-store';

import reloadState, {reloadPageTree} from './reloadState';
import {watchCurrentDocument as watchContentTreeCurrentDocument} from '../../UI/ContentTree';

//
// "reloadPageTree" was introduced in the 8.x line to be able to sequence the page tree
// reload with the reload of the guest frame. Neos 9 reloads all nodes of the current
// document via a dedicated endpoint instead, so there is nothing to test there.
//
const describeIfSupported = typeof reloadPageTree === 'function' ? describe : describe.skip;

const SITE_CONTEXT_PATH = '/site@user-admin;language=en_US';
const DOCUMENT_CONTEXT_PATH = '/site/document@user-admin;language=en_US';
const CONTENT_CONTEXT_PATH = '/site/document/text@user-admin;language=en_US';

const configuration = {
    nodeTree: {
        loadingDepth: 2,
        presets: {
            default: {
                baseNodeType: 'Neos.Neos:Document'
            }
        }
    },
    structureTree: {
        loadingDepth: 2
    }
};

const globalRegistry = {
    get: () => ({
        getRole: role => ({
            content: 'Neos.Neos:Content',
            contentCollection: 'Neos.Neos:ContentCollection'
        })[role]
    })
};

const pageTreeNodes = [
    {
        contextPath: SITE_CONTEXT_PATH,
        nodeType: 'Neos.Neos:Site',
        label: 'Site',
        children: [{contextPath: DOCUMENT_CONTEXT_PATH}]
    },
    {
        contextPath: DOCUMENT_CONTEXT_PATH,
        nodeType: 'Neos.Neos:Document',
        label: 'Document',
        parent: SITE_CONTEXT_PATH,
        children: []
    }
];

const contentNodes = [
    {
        contextPath: CONTENT_CONTEXT_PATH,
        nodeType: 'Neos.Neos:Text',
        label: 'Text',
        parent: DOCUMENT_CONTEXT_PATH,
        isFullyLoaded: true
    }
];

const createInitialState = () => ({
    cr: {
        nodes: {
            byContextPath: {
                [SITE_CONTEXT_PATH]: pageTreeNodes[0],
                [DOCUMENT_CONTEXT_PATH]: pageTreeNodes[1],
                [CONTENT_CONTEXT_PATH]: contentNodes[0]
            },
            siteNode: SITE_CONTEXT_PATH,
            documentNode: DOCUMENT_CONTEXT_PATH,
            focused: {contextPaths: [], fusionPath: null},
            toBeRemoved: [],
            clipboard: [],
            clipboardMode: null,
            inlineValidationErrors: {}
        }
    }
});

const createSignal = () => {
    let resolve;
    const promise = new Promise(r => {
        resolve = r;
    });

    return {promise, resolve};
};

const flushAsyncWork = () => new Promise(resolve => setTimeout(resolve, 0));

describeIfSupported('reloadState()', () => {
    let store;
    let sagaMiddleware;
    let pageTreeReloaded;
    let contentNodesLoaded;

    //
    // The backend answers the page tree query and the content node query of the content
    // tree. Both of them are asynchronous, so the order in which they are resolved is
    // relevant: the content nodes must not be loaded before the node state was replaced,
    // because they would be overwritten by the replacement.
    //
    const setup = ({pageTreeDelay, contentNodesDelay}) => {
        pageTreeReloaded = createSignal();
        contentNodesLoaded = createSignal();

        window.neos = {
            q: jest.fn(() => ({
                neosUiDefaultNodes: () => ({
                    getForTree: () => new Promise(resolve => setTimeout(() => {
                        pageTreeReloaded.resolve();
                        resolve(pageTreeNodes);
                    }, pageTreeDelay)),
                    get: () => new Promise(resolve => setTimeout(() => {
                        contentNodesLoaded.resolve();
                        resolve(contentNodes);
                    }, contentNodesDelay))
                })
            }))
        };

        sagaMiddleware = createSagaMiddleware();
        store = createStore(reducer, createInitialState(), applyMiddleware(sagaMiddleware));

        sagaMiddleware.run(reloadState, {configuration});
        sagaMiddleware.run(watchContentTreeCurrentDocument, {globalRegistry, configuration});
    };

    afterEach(() => {
        delete window.neos;
    });

    it('should replace the node state with the page tree nodes', async () => {
        setup({pageTreeDelay: 0, contentNodesDelay: 0});

        store.dispatch(actions.CR.Nodes.reloadState());

        await flushAsyncWork();

        expect(Object.keys(store.getState().cr.nodes.byContextPath)).toEqual([
            SITE_CONTEXT_PATH,
            DOCUMENT_CONTEXT_PATH
        ]);
    });

    it('should keep the content nodes when the state is merged', async () => {
        setup({pageTreeDelay: 0, contentNodesDelay: 0});

        store.dispatch(actions.CR.Nodes.reloadState({merge: true}));

        await flushAsyncWork();

        expect(Object.keys(store.getState().cr.nodes.byContextPath)).toContain(CONTENT_CONTEXT_PATH);
    });

    it('should keep the site and the document node in the state', async () => {
        setup({pageTreeDelay: 0, contentNodesDelay: 0});

        store.dispatch(actions.CR.Nodes.reloadState());

        await flushAsyncWork();

        expect(store.getState().cr.nodes.siteNode).toBe(SITE_CONTEXT_PATH);
        expect(store.getState().cr.nodes.documentNode).toBe(DOCUMENT_CONTEXT_PATH);
    });

    it('should keep the content nodes when the content nodes are loaded before the page tree was reloaded', async () => {
        setup({pageTreeDelay: 20, contentNodesDelay: 0});

        store.dispatch(actions.CR.Nodes.reloadState());

        await Promise.all([pageTreeReloaded.promise, contentNodesLoaded.promise]);
        await flushAsyncWork();

        expect(store.getState().cr.nodes.byContextPath[CONTENT_CONTEXT_PATH]).toBeDefined();
    });
});
