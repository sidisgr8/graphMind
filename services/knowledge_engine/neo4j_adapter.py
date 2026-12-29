"""Optional Neo4j AuraDB Cypher adapter (lazy-loads neo4j driver only when NEO4J_URI is set)."""

from dataclasses import dataclass

from services.knowledge_engine.extractor import ExtractedEdge, ExtractedNode


@dataclass
class Neo4jConfig:
    uri: str
    username: str = "neo4j"
    password: str = ""
    database: str = "neo4j"


class Neo4jGraphAdapter:
    """Syncs extracted nodes/edges with strict owner_scope isolation into Neo4j."""

    def __init__(self, config: Neo4jConfig) -> None:
        self.config = config
        self._driver = None

    def _get_driver(self):  # type: ignore[no-untyped-def]
        if self._driver is None:
            from neo4j import GraphDatabase  # type: ignore[import-not-found]

            self._driver = GraphDatabase.driver(
                self.config.uri,
                auth=(self.config.username, self.config.password),
            )
        return self._driver

    def upsert_paper_subgraph(
        self,
        owner_scope: str,
        nodes: list[ExtractedNode],
        edges: list[ExtractedEdge],
    ) -> None:
        driver = self._get_driver()
        with driver.session(database=self.config.database) as session:
            for node in nodes:
                session.run(
                    f"""
                    MERGE (n:{node.node_type} {{
                        owner_scope: $owner_scope,
                        canonical_key: $canonical_key
                    }})
                    SET n.label = $label, n.year = $year, n.paper_id = $paper_id
                    """,
                    owner_scope=owner_scope,
                    canonical_key=node.canonical_key,
                    label=node.label,
                    year=node.year,
                    paper_id=node.paper_id,
                )
            for edge in edges:
                session.run(
                    f"""
                    MATCH (s:{edge.source_type} {{
                        owner_scope: $owner_scope,
                        canonical_key: $src_key
                    }})
                    MATCH (t:{edge.target_type} {{
                        owner_scope: $owner_scope,
                        canonical_key: $tgt_key
                    }})
                    MERGE (s)-[r:{edge.relation_type} {{source_paper_id: $source_paper_id}}]->(t)
                    SET r.owner_scope = $owner_scope,
                        r.page_ref = $page_ref,
                        r.evidence_snippet = $snippet,
                        r.confidence = $confidence,
                        r.extraction_method = $method
                    """,
                    owner_scope=owner_scope,
                    src_key=edge.source_key,
                    tgt_key=edge.target_key,
                    source_paper_id=edge.source_paper_id,
                    page_ref=edge.page_ref,
                    snippet=edge.evidence_snippet,
                    confidence=edge.confidence,
                    method=edge.extraction_method,
                )

    def close(self) -> None:
        if self._driver is not None:
            self._driver.close()
            self._driver = None
