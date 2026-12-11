# Story CYBER-633 - owner: Hiba
# EKS nodes --1514/1515--> NLB security group --1514/1515--> instance security group.
# The source restriction to the node security group is enforced on the NLB: behind a load balancer the instance
# sees the traffic coming through the NLB, so its own rules reference the NLB security group (a rule referencing
# the node security group would not match traffic forwarded by the NLB). Nothing is open to 0.0.0.0/0 inbound.

resource "aws_security_group" "nlb" {
  name        = "${var.name_prefix}-nlb"
  description = "Internal NLB of Wazuh: agent traffic from the EKS nodes only"
  vpc_id      = var.vpc_id
  tags        = merge(local.tags, { "Name" = "${var.name_prefix}-nlb" })
}

resource "aws_vpc_security_group_ingress_rule" "nlb_from_nodes" {
  for_each = local.agent_ports

  security_group_id            = aws_security_group.nlb.id
  description                  = "Wazuh agent ${each.key} from the EKS nodes"
  referenced_security_group_id = var.eks_node_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = each.value
  to_port                      = each.value
  tags                         = local.tags
}

resource "aws_vpc_security_group_egress_rule" "nlb_to_instance" {
  for_each = local.agent_ports

  security_group_id            = aws_security_group.nlb.id
  description                  = "Wazuh agent ${each.key} and health checks to the manager"
  referenced_security_group_id = aws_security_group.instance.id
  ip_protocol                  = "tcp"
  from_port                    = each.value
  to_port                      = each.value
  tags                         = local.tags
}

resource "aws_security_group" "instance" {
  name        = "${var.name_prefix}-instance"
  description = "Wazuh manager: agent ports from the NLB only, no SSH, HTTPS egress for packages, SSM and Secrets Manager"
  vpc_id      = var.vpc_id
  tags        = merge(local.tags, { "Name" = "${var.name_prefix}-instance" })
}

resource "aws_vpc_security_group_ingress_rule" "instance_from_nlb" {
  for_each = local.agent_ports

  security_group_id            = aws_security_group.instance.id
  description                  = "Wazuh agent ${each.key} and health checks from the NLB"
  referenced_security_group_id = aws_security_group.nlb.id
  ip_protocol                  = "tcp"
  from_port                    = each.value
  to_port                      = each.value
  tags                         = local.tags
}

# HTTPS only: Wazuh and Amazon Linux package repositories, SSM, Secrets Manager. DNS goes to the VPC resolver,
# which security groups do not filter. Assumption: the network root gives the private subnets a NAT gateway
# (or VPC endpoints plus a proxy); see var.https_egress_cidr_blocks.
resource "aws_vpc_security_group_egress_rule" "instance_https" {
  for_each = toset(var.https_egress_cidr_blocks)

  security_group_id = aws_security_group.instance.id
  description       = "HTTPS for packages, SSM and Secrets Manager"
  cidr_ipv4         = each.value
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  tags              = local.tags
}
