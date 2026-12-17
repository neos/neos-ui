import {expectSaga} from 'redux-saga-test-plan';

import {actions} from '@neos-project/neos-ui-redux-store';

import {inspectorSaga} from './index';

const NODE_CONTEXT_PATH = '/site/document/text@user-admin;language=en_US';

const globalRegistry = {
    get: () => ({
        get: () => null
    })
};

describe('inspectorSaga()', () => {
    let q;

    beforeEach(() => {
        //
        // The flow query API only accepts a context path, an array or an object containing a
        // context path - everything else throws.
        //
        q = jest.fn(contextPath => {
            if (!contextPath || (typeof contextPath !== 'object' && typeof contextPath !== 'string')) {
                throw new Error('Please provide either a string, an array or an object containing a `contextPath` to the FlowQuery API.');
            }

            return {
                get: () => Promise.resolve([])
            };
        });

        window.neos = {q};
    });

    afterEach(() => {
        delete window.neos;
    });

    it('should load the focused node if it is not fully loaded', async () => {
        const get = jest.fn(() => Promise.resolve([{
            contextPath: NODE_CONTEXT_PATH,
            nodeType: 'Neos.Neos:Text',
            isFullyLoaded: true
        }]));
        q.mockImplementation(() => ({get}));
        await expectSaga(inspectorSaga, {globalRegistry})
            .withState({
                cr: {
                    nodes: {
                        byContextPath: {
                            [NODE_CONTEXT_PATH]: {
                                contextPath: NODE_CONTEXT_PATH,
                                nodeType: 'Neos.Neos:Text',
                                isFullyLoaded: false
                            }
                        },
                        focused: {contextPaths: [NODE_CONTEXT_PATH], fusionPath: null},
                        documentNode: NODE_CONTEXT_PATH
                    }
                }
            })
            .dispatch(actions.System.ready())
            .dispatch(actions.CR.Nodes.focus(NODE_CONTEXT_PATH, null))
            .silentRun(50);

        expect(get).toHaveBeenCalled();
    });

    it('should not query the backend when the focused node is not in the store', async () => {
        //
        // The focused node may be missing from the store while the node state is replaced
        // after a discard. Querying the backend with a missing node would throw.
        //
        await expectSaga(inspectorSaga, {globalRegistry})
            .withState({
                cr: {
                    nodes: {
                        byContextPath: {},
                        focused: {contextPaths: [NODE_CONTEXT_PATH], fusionPath: null},
                        documentNode: NODE_CONTEXT_PATH
                    }
                }
            })
            .dispatch(actions.System.ready())
            .dispatch(actions.CR.Nodes.focus(NODE_CONTEXT_PATH, null))
            .silentRun(50);

        expect(q).not.toHaveBeenCalled();
    });
});
