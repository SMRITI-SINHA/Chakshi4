import { pool } from '../config/database.js';

/**
 * Track API cost for analytics
 */
export async function trackCost(data) {
  const {
    userId,
    operationType,
    model,
    inputTokens = 0,
    outputTokens = 0,
    cost,
    metadata = {}
  } = data;

  try {
    await pool.query(
      `INSERT INTO cost_tracking (user_id, operation_type, model, input_tokens, output_tokens, cost, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [userId, operationType, model, inputTokens, outputTokens, cost, metadata]
    );
  } catch (error) {
    console.error('Error tracking cost:', error);
    // Don't throw - cost tracking shouldn't break the main flow
  }
}

/**
 * Get cost analytics for a user
 */
export async function getUserCostAnalytics(userId, days = 30) {
  const result = await pool.query(
    `SELECT
      DATE(created_at) as date,
      operation_type,
      model,
      COUNT(*) as operation_count,
      SUM(input_tokens) as total_input_tokens,
      SUM(output_tokens) as total_output_tokens,
      SUM(cost) as total_cost
    FROM cost_tracking
    WHERE user_id = $1
      AND created_at >= NOW() - INTERVAL '${days} days'
    GROUP BY DATE(created_at), operation_type, model
    ORDER BY date DESC`,
    [userId]
  );

  return result.rows;
}

/**
 * Get total cost for a user
 */
export async function getUserTotalCost(userId, days = 30) {
  const result = await pool.query(
    `SELECT
      SUM(cost) as total_cost,
      COUNT(*) as total_operations,
      AVG(cost) as avg_cost_per_operation
    FROM cost_tracking
    WHERE user_id = $1
      AND created_at >= NOW() - INTERVAL '${days} days'`,
    [userId]
  );

  return result.rows[0];
}

/**
 * Get system-wide cost analytics (admin)
 */
export async function getSystemCostAnalytics(days = 30) {
  const result = await pool.query(
    `SELECT
      DATE(created_at) as date,
      operation_type,
      model,
      COUNT(*) as operation_count,
      SUM(cost) as total_cost,
      AVG(cost) as avg_cost
    FROM cost_tracking
    WHERE created_at >= NOW() - INTERVAL '${days} days'
    GROUP BY DATE(created_at), operation_type, model
    ORDER BY date DESC, total_cost DESC`
  );

  return result.rows;
}

/**
 * Check if operation would exceed budget
 */
export async function checkBudget(userId, estimatedCost, dailyLimit = 100) {
  const result = await pool.query(
    `SELECT SUM(cost) as today_cost
    FROM cost_tracking
    WHERE user_id = $1
      AND created_at >= CURRENT_DATE`,
    [userId]
  );

  const todayCost = parseFloat(result.rows[0]?.today_cost || 0);
  const wouldExceed = (todayCost + estimatedCost) > dailyLimit;

  return {
    currentCost: todayCost,
    estimatedTotal: todayCost + estimatedCost,
    dailyLimit,
    wouldExceed
  };
}

export default { trackCost, getUserCostAnalytics, getUserTotalCost, getSystemCostAnalytics, checkBudget };
