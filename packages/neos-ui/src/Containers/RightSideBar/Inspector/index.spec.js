import {getViewConfigurationFor} from './index';

describe('getViewConfigurationFor()', () => {
    it('should return the view configuration of the node type', () => {
        const nodeTypesRegistry = {
            getInspectorViewConfigurationFor: jest.fn(() => 'viewConfiguration')
        };

        expect(getViewConfigurationFor(nodeTypesRegistry, {nodeType: 'Neos.Neos:Text'})).toBe('viewConfiguration');
        expect(nodeTypesRegistry.getInspectorViewConfigurationFor).toHaveBeenCalledWith('Neos.Neos:Text');
    });

    it('should not query the node types registry when the node is missing', () => {
        //
        // The focused node may be missing from the store while the node state is replaced
        // after a discard.
        //
        const nodeTypesRegistry = {
            getInspectorViewConfigurationFor: jest.fn()
        };

        expect(getViewConfigurationFor(nodeTypesRegistry, null)).toBe(null);
        expect(nodeTypesRegistry.getInspectorViewConfigurationFor).not.toHaveBeenCalled();
    });
});
