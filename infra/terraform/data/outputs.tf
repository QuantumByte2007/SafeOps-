output "database_address" {
  description = "Host name of the database, reachable from the EKS nodes only"
  value       = aws_db_instance.postgres.address
}

output "database_secret_names" {
  description = "Secrets Manager names of the service logins (keys: host, port, dbname, username, password)"
  value       = { for key, secret in aws_secretsmanager_secret.database : key => secret.name }
}

output "database_security_group_id" {
  description = "Security group of the database"
  value       = aws_security_group.database.id
}
