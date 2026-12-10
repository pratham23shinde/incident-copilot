package dev.incidentcopilot.incident.approval;

import dev.incidentcopilot.incident.model.Risk;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ApprovalPolicyTest {

    @Test
    void rollbacksDeletesAndZeroReplicasAreHighRisk() {
        assertThat(ApprovalPolicy.classify("helm rollback checkout-api 0")).isEqualTo(Risk.HIGH);
        assertThat(ApprovalPolicy.classify("kubectl delete pod api-7f9")).isEqualTo(Risk.HIGH);
        assertThat(ApprovalPolicy.classify("kubectl -n commerce scale deploy/recommendations --replicas=0")).isEqualTo(Risk.HIGH);
        assertThat(ApprovalPolicy.classify("DROP TABLE carts")).isEqualTo(Risk.HIGH);
    }

    @Test
    void restartsAndScalingAreMediumRisk() {
        assertThat(ApprovalPolicy.classify("kubectl -n platform rollout restart deploy/notifications")).isEqualTo(Risk.MEDIUM);
        assertThat(ApprovalPolicy.classify("kubectl -n commerce scale deploy/checkout --replicas=8")).isEqualTo(Risk.MEDIUM);
    }

    @Test
    void readOnlyCommandsAreLowRisk() {
        assertThat(ApprovalPolicy.classify("kubectl get pods -n commerce")).isEqualTo(Risk.LOW);
        assertThat(ApprovalPolicy.classify("SELECT query FROM pg_stat_statements LIMIT 10")).isEqualTo(Risk.LOW);
    }

    @Test
    void onlyLowRiskInScopeSkipsThePerson() {
        assertThat(ApprovalPolicy.autoApprove(Risk.LOW, true)).isTrue();
        assertThat(ApprovalPolicy.autoApprove(Risk.LOW, false)).isFalse();
        assertThat(ApprovalPolicy.autoApprove(Risk.MEDIUM, true)).isFalse();
        assertThat(ApprovalPolicy.autoApprove(Risk.HIGH, true)).isFalse();
    }
}
