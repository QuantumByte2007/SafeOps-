# Story CYBER-633 - owner: Hiba
# Internal Network Load Balancer: only the two agent ports. API (55000) and dashboard (443) have no listener.

resource "aws_lb" "wazuh" {
  #checkov:skip=CKV_AWS_150:The environment is destroyed after each jury session (CYBER-624); deletion protection would block terraform destroy.
  name               = "${var.name_prefix}-nlb"
  internal           = true
  load_balancer_type = "network"
  subnets            = var.private_subnet_ids
  security_groups    = [aws_security_group.nlb.id]

  enable_cross_zone_load_balancing = true
  # The environment is destroyed after each jury session (CYBER-624): no deletion protection.
  enable_deletion_protection = false
  # Apply the security group to PrivateLink traffic too (no bypass through an endpoint service).
  enforce_security_group_inbound_rules_on_private_link_traffic = "on"

  dynamic "access_logs" {
    for_each = var.nlb_access_logs_bucket == null ? [] : [var.nlb_access_logs_bucket]
    content {
      bucket  = access_logs.value
      prefix  = var.name_prefix
      enabled = true
    }
  }

  tags = local.tags
}

resource "aws_lb_target_group" "agent" {
  for_each = local.agent_ports

  name        = "${var.name_prefix}-${each.value}"
  port        = each.value
  protocol    = "TCP"
  target_type = "instance"
  vpc_id      = var.vpc_id
  # The manager sees the node address of each agent (useful in alerts).
  preserve_client_ip = true

  health_check {
    protocol            = "TCP"
    port                = "traffic-port"
    interval            = 30
    healthy_threshold   = 3
    unhealthy_threshold = 3
  }

  tags = local.tags
}

resource "aws_lb_target_group_attachment" "agent" {
  for_each = local.agent_ports

  target_group_arn = aws_lb_target_group.agent[each.key].arn
  target_id        = aws_instance.wazuh.id
  port             = each.value
}

resource "aws_lb_listener" "agent" {
  for_each = local.agent_ports

  load_balancer_arn = aws_lb.wazuh.arn
  port              = each.value
  protocol          = "TCP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.agent[each.key].arn
  }

  tags = local.tags
}
