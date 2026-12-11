import {createStore, applyMiddleware} from 'redux';
import createSagaMiddleware from 'redux-saga';

import {reducer, actions, actionTypes} from '@neos-project/neos-ui-redux-store';

import * as publish from './index';
import reloadState from '../CR/NodeOperations/reloadState';
import {watchCurrentDocument as watchContentTreeCurrentDocument} from '../UI/ContentTree';

const SITE_CONTEXT_PATH = '/site@user-admin;language=en_US';
const DOCUMENT_CONTEXT_PATH = '/site/document@user-admin;language=en_US';
const CONTENT_CONTEXT_PATH = '/site/document/text@user-admin;language=en_US';
const DEEP_CONTENT_CONTEXT_PATH = '/site/document/text/deep-text@user-admin;language=en_US';

const {discardIfConfirmed} = publish;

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

//
// The nodes of the page tree, as they are returned by the backend. They only contain
// document nodes - the content nodes are loaded separately.
//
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

//
// The content nodes, as they are known to the content tree. The content tree only loads the
// nodes up to the configured loading depth.
//
const contentNodes = {
    [CONTENT_CONTEXT_PATH]: {
        contextPath: CONTENT_CONTEXT_PATH,
        nodeType: 'Neos.Neos:Text',
        label: 'Text',
        parent: DOCUMENT_CONTEXT_PATH,
        isFullyLoaded: true,
        properties: {text: 'Some text'}
    }
};

//
// The content nodes, as they are merged into the store by the guest frame, once it finished
// loading the re-rendered document. The guest frame knows all nodes of the document, even
// the ones below the loading depth of the content tree.
//
const guestFrameNodes = {
    ...contentNodes,
    [DEEP_CONTENT_CONTEXT_PATH]: {
        contextPath: DEEP_CONTENT_CONTEXT_PATH,
        nodeType: 'Neos.Neos:Text',
        label: 'Deep text',
        parent: CONTENT_CONTEXT_PATH,
        isFullyLoaded: true,
        properties: {text: 'Some deep text'}
    }
};

const createInitialState = () => ({
    cr: {
        nodes: {
            byContextPath: {
                [SITE_CONTEXT_PATH]: pageTreeNodes[0],
                [DOCUMENT_CONTEXT_PATH]: pageTreeNodes[1],
                [CONTENT_CONTEXT_PATH]: contentNodes[CONTENT_CONTEXT_PATH],
                [DEEP_CONTENT_CONTEXT_PATH]: guestFrameNodes[DEEP_CONTENT_CONTEXT_PATH]
            },
            siteNode: SITE_CONTEXT_PATH,
            documentNode: DOCUMENT_CONTEXT_PATH,
            focused: {contextPaths: [], fusionPath: null},
            toBeRemoved: [],
            clipboard: [],
            clipboardMode: null,
            inlineValidationErrors: {}
        },
        workspaces: {
            personalWorkspace: {name: 'user-admin', publishableNodes: [], baseWorkspace: 'live'},
            toBeDiscarded: []
        }
    },
    ui: {
        pageTree: {
            focused: [],
            toggled: [],
            visible: null,
            intermediate: [],
            loading: [],
            errors: [],
            query: '',
            filterNodeType: ''
        },
        remote: {isSaving: false, isPublishing: false, isDiscarding: false}
    }
});

const createSignal = () => {
    let resolve;
    const promise = new Promise(r => {
        resolve = r;
    });

    return {promise, resolve};
};

//
// Waits for all pending promise callbacks and timers to be processed.
//
const flushAsyncWork = () => new Promise(resolve => setTimeout(resolve, 0));

//
// TODO: Remove during an up-merge to 9.0 as the tested method is deprecated
//
describe('discardIfConfirmed()', () => {
    let store;
    let sagaMiddleware;
    let events;
    let discardFinished;
    let pageTreeReloaded;
    let guestFrameLoaded;

    //
    // The guest frame merges the content nodes of the rendered document into the store, as
    // soon as it finished loading. We simulate this behaviour here, so that we can observe
    // the interplay between the guest frame and the node state.
    //
    const simulateGuestFrame = ({loadDelay}) => {
        const guestFrameDidLoad = createSignal();

        jest.spyOn(document, 'getElementsByName').mockImplementation(() => [
            {
                contentDocument: {
                    location: {
                        reload: () => {
                            events.push('GUEST_FRAME_RELOAD');
                            setTimeout(() => {
                                store.dispatch(actions.CR.Nodes.merge(guestFrameNodes));
                                events.push('GUEST_FRAME_MERGED_CONTENT_NODES');
                                guestFrameDidLoad.resolve();
                            }, loadDelay);
                        }
                    }
                }
            }
        ]);

        return guestFrameDidLoad.promise;
    };

    const setup = ({guestFrameLoadDelay, pageTreeReloadDelay}) => {
        events = [];
        discardFinished = createSignal();
        pageTreeReloaded = createSignal();

        guestFrameLoaded = simulateGuestFrame({loadDelay: guestFrameLoadDelay});

        //
        // The page tree query only returns document nodes, the content nodes are loaded
        // separately - by the content tree and by the guest frame.
        //
        window.neos = {
            endpoints: {
                discard: jest.fn(() => {
                    discardFinished.resolve();
                    return Promise.resolve({success: true});
                })
            },
            q: jest.fn(() => ({
                neosUiDefaultNodes: () => ({
                    getForTree: () => new Promise(resolve => setTimeout(() => {
                        pageTreeReloaded.resolve();
                        resolve(pageTreeNodes);
                    }, pageTreeReloadDelay)),
                    get: () => Promise.resolve(Object.values(contentNodes))
                })
            }))
        };

        sagaMiddleware = createSagaMiddleware();
        store = createStore(reducer, createInitialState(), applyMiddleware(
            sagaMiddleware,
            () => next => action => {
                events.push(action.type);
                return next(action);
            }
        ));

        sagaMiddleware.run(discardIfConfirmed, {configuration});
        sagaMiddleware.run(reloadState, {configuration});
        sagaMiddleware.run(watchContentTreeCurrentDocument, {globalRegistry, configuration});
    };

    afterEach(() => {
        jest.restoreAllMocks();
        delete window.neos;
    });

    it('should keep the content nodes of the reloaded guest frame in the store', async () => {
        //
        // The guest frame finishes loading before the page tree was reloaded - this is the
        // order in which the content nodes used to get overwritten by the page tree state.
        //
        setup({guestFrameLoadDelay: 0, pageTreeReloadDelay: 20});

        store.dispatch(actions.CR.Workspaces.commenceDiscard([CONTENT_CONTEXT_PATH]));

        // Give the saga the chance to register its "take" for the confirmation
        await flushAsyncWork();

        store.dispatch(actions.CR.Workspaces.confirmDiscard());

        await Promise.all([discardFinished.promise, pageTreeReloaded.promise, guestFrameLoaded]);
        await flushAsyncWork();

        expect(events).toContain('GUEST_FRAME_RELOAD');
        expect(store.getState().cr.nodes.byContextPath[CONTENT_CONTEXT_PATH]).toBeDefined();
    });

    it('should keep the content nodes of the reloaded guest frame in the store, even if the page tree was reloaded first', async () => {
        setup({guestFrameLoadDelay: 20, pageTreeReloadDelay: 0});

        store.dispatch(actions.CR.Workspaces.commenceDiscard([CONTENT_CONTEXT_PATH]));

        await flushAsyncWork();

        store.dispatch(actions.CR.Workspaces.confirmDiscard());

        await Promise.all([discardFinished.promise, pageTreeReloaded.promise, guestFrameLoaded]);
        await flushAsyncWork();

        expect(events).toContain('GUEST_FRAME_RELOAD');
        expect(store.getState().cr.nodes.byContextPath[CONTENT_CONTEXT_PATH]).toBeDefined();
    });

    it('should only reload the guest frame after the node state has been replaced', async () => {
        setup({guestFrameLoadDelay: 0, pageTreeReloadDelay: 20});

        store.dispatch(actions.CR.Workspaces.commenceDiscard([CONTENT_CONTEXT_PATH]));

        await flushAsyncWork();

        store.dispatch(actions.CR.Workspaces.confirmDiscard());

        await Promise.all([discardFinished.promise, pageTreeReloaded.promise, guestFrameLoaded]);
        await flushAsyncWork();

        expect(events.indexOf(actionTypes.CR.Nodes.SET_STATE)).toBeGreaterThan(-1);
        expect(events.indexOf(actionTypes.CR.Nodes.SET_STATE)).toBeLessThan(events.indexOf('GUEST_FRAME_RELOAD'));
    });

    it('should keep the content nodes when the content tree and the guest frame are loaded at the same time', async () => {
        setup({guestFrameLoadDelay: 0, pageTreeReloadDelay: 20});

        store.dispatch(actions.CR.Workspaces.commenceDiscard([CONTENT_CONTEXT_PATH]));

        await flushAsyncWork();

        store.dispatch(actions.CR.Workspaces.confirmDiscard());

        await Promise.all([discardFinished.promise, pageTreeReloaded.promise, guestFrameLoaded]);
        await flushAsyncWork();

        expect(store.getState().cr.nodes.byContextPath[CONTENT_CONTEXT_PATH]).toBeDefined();
    });

    it('should keep the content nodes that only the guest frame knows about', async () => {
        setup({guestFrameLoadDelay: 0, pageTreeReloadDelay: 20});

        store.dispatch(actions.CR.Workspaces.commenceDiscard([CONTENT_CONTEXT_PATH]));

        await flushAsyncWork();

        store.dispatch(actions.CR.Workspaces.confirmDiscard());

        await Promise.all([discardFinished.promise, pageTreeReloaded.promise, guestFrameLoaded]);
        await flushAsyncWork();

        //
        // The content tree does not know the deeply nested nodes, so they would be lost
        // if the guest frame was reloaded before the node state was replaced.
        //
        expect(store.getState().cr.nodes.byContextPath[DEEP_CONTENT_CONTEXT_PATH]).toBeDefined();
    });
});
