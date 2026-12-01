import {SelectionModeTypes} from '@neos-project/neos-ts-interfaces';
import {isNode, Node, NodeMap, NodeContextPath, NodeChildren} from '@neos-project/neos-ui-contentrepository-model';

//
// Helper function to determine allowed node types
//
export const getAllowedNodeTypesTakingAutoCreatedIntoAccount = (baseNode: Node, parentOfBaseNode: Node, nodeTypesRegistry: any) => {
    if (!baseNode) {
        return [];
    }
    if (baseNode.isAutoCreated) {
        if (!parentOfBaseNode) {
            return [];
        }
        return nodeTypesRegistry.getAllowedGrandChildNodeTypes(
            parentOfBaseNode.nodeType,
            baseNode.name
        );
    }

    // Not auto created
    return nodeTypesRegistry.getAllowedChildNodeTypes(baseNode.nodeType);
};

//
// Helper function to check if the node is collapsed
//
export const isNodeCollapsed = (node: Node, isToggled: boolean, rootNode: Node, loadingDepth: number) => {
    const isCollapsedByDefault = loadingDepth === 0 ? false : node.depth - rootNode.depth >= loadingDepth;
    return (isCollapsedByDefault && !isToggled) || (!isCollapsedByDefault && isToggled);
};

//
// Helper function to merge two lists of children of a node
//
// IMPORTANT: The children of a node are rendered differently depending on the
// representation which was requested from the server: The document tree only
// contains the document children, while a fully loaded node also contains the
// content collections. Such lists must therefore be merged by context path and
// never by index, as only the context path is unique.
//
export const mergeNodeChildren = (existingChildren: NodeChildren, newChildren: NodeChildren): NodeChildren => {
    const mergedChildren: NodeChildren = [];
    const indexByContextPath = new Map<NodeContextPath, number>();

    [...existingChildren, ...newChildren].forEach(child => {
        if (!child || !child.contextPath) {
            return;
        }
        const existingIndex = indexByContextPath.get(child.contextPath);
        if (existingIndex === undefined) {
            indexByContextPath.set(child.contextPath, mergedChildren.length);
            mergedChildren.push(child);
        } else {
            // The child is already known, so we only refresh the information about it
            mergedChildren[existingIndex] = {...mergedChildren[existingIndex], ...child};
        }
    });

    return mergedChildren;
};

export const getNodeOrThrow = (nodeMap: NodeMap, contextPath: NodeContextPath) => {
    const node = nodeMap[contextPath];
    if (!isNode(node)) {
        throw new Error(`Node with context path ${contextPath} is not in state`);
    }
    return node;
};

export const calculateNewFocusedNodes = (selectionMode: SelectionModeTypes, contextPath: NodeContextPath, focusedNodesContextPaths: NodeContextPath[], nodesByContextPath: NodeMap): NodeContextPath[] | null => {
    if (selectionMode === SelectionModeTypes.SINGLE_SELECT) {
        return [contextPath];
    }
    if (selectionMode === SelectionModeTypes.RANGE_SELECT) {
        const lastSelectedNodeContextPath = focusedNodesContextPaths[focusedNodesContextPaths.length - 1];
        const lastSelectedNode = nodesByContextPath[lastSelectedNodeContextPath];
        if (lastSelectedNode && lastSelectedNode.parent) {
            const parentNode = getNodeOrThrow(nodesByContextPath, lastSelectedNode.parent);
            const tempSelection: string[] = [];
            let startSelectionFlag = false;
            // if both start and end nodes are within children, then we can do range select
            const startAndEndOfSelectionAreOnOneLevel = parentNode.children.some(child => {
                if (child.contextPath === lastSelectedNodeContextPath || child.contextPath === contextPath) {
                    if (startSelectionFlag) { // if matches for the second time it means that both start and end of selection were found
                        tempSelection.push(child.contextPath); // also push the last node
                        return true;
                    }
                    startSelectionFlag = true;
                }
                if (startSelectionFlag) {
                    tempSelection.push(child.contextPath);
                }
                return false;
            });
            if (startAndEndOfSelectionAreOnOneLevel) {
                const focusedNodesContextPathsSet = new Set(focusedNodesContextPaths);
                tempSelection.forEach(contextPath => focusedNodesContextPathsSet.add(contextPath));
                return [...focusedNodesContextPathsSet] as string[];
            }
        }
    } else {
        const focusedNodesContextPathsSet = new Set(focusedNodesContextPaths);
        if (focusedNodesContextPathsSet.has(contextPath)) {
            focusedNodesContextPathsSet.delete(contextPath);
        } else {
            focusedNodesContextPathsSet.add(contextPath);
        }
        return [...focusedNodesContextPathsSet];
    }
    return null;
};
